import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {initial,apply,order,squad,empty,autoOpenTest,melbourneClock,scheduleDiagnostics,visible,teamScore,validateBackup} from "../src/engine.mjs";
import {spectatorView} from "../src/spectator.mjs";
import worker from "../src/worker.mjs";
import {fetchReview} from "../src/provider.mjs";
const admin={role:"admin",team:null}, manager=team=>({role:"manager",team});
const now=Date.parse("2026-12-18T03:00:00Z");
function setup(at=now){
  const s=initial();
  s.players=Array.from({length:28},(_,i)=>({id:"p"+i,name:"Player "+i,country:i<14?"AUS":"NZ",role:i%2?"Bowler":"Batter"}));
  apply(s,admin,{type:"startDraft"},at-86400000);
  for(const t of order(s)){
    const p=s.players.find(p=>p.role===(squad(s,t).length%2?"Bowler":"Batter")&&!s.draft.picks.some(x=>x.player===p.id));
    apply(s,manager(t),{type:"pick",team:t,player:p.id},at-86400000);
  }
  for(const round of [1,2]){
    for(const t of s.teams)apply(s,manager(t.id),{type:"lineup",match:round,team:t.id,ids:squad(s,t.id).slice(0,4).map(p=>p.id)},at-86400000);
  }
  apply(s,admin,{type:"openMatch",match:1},at-86400000);
  for(const id of Object.values(s.matches[0].lineups).flat())s.matches[0].stats[id]=empty();
  apply(s,admin,{type:"finalise",match:1},at-86400000);
  const m=s.matches[1], day=melbourneClock(new Date(at)).day;
  Object.assign(m,{name:"Test 2 – Adelaide",start:day,end:day,deadline:new Date(at-60000).toISOString(),apiId:"adelaide",auto:true});
  const p=m.lineups[1][0], vals=empty();vals[0]=42;
  apply(s,admin,{type:"stats",match:2,player:p,values:vals},at-1000);
  return {s,m,p};
}
const evidence={matchId:"adelaide",started:true,ended:false};
test("provider-confirmed automatic opening reveals saved Adelaide scores, preserving stats, overrides, locked selections and official ladder",()=>{
  const {s,m}=setup(), before=structuredClone(m), official=spectatorView(s,now).standings;
  assert.equal(spectatorView(s,now).matches[1].fixtures[0].homePoints,null);
  assert.equal(autoOpenTest(s,m,evidence,now).outcome,"opened");
  assert.deepEqual(m,{...before,status:"live"});
  const view=spectatorView(s,now);
  assert.equal(view.matches[1].fixtures[0].homePoints,42);
  assert.deepEqual(view.standings,official);assert.equal(view.liveRounds[0].id,2);
  assert.equal(view.matches[1].lastScorePublishedAt,before.lastScorePublishedAt);
  assert.equal(autoOpenTest(s,m,evidence,now),null);
  assert.doesNotThrow(()=>validateBackup({format:"fsbciccc-backup-v1",state:s}));
});
test("automatic opening refuses unknown/wrong provider, early/missing deadline, wrong date, unfinished prior Test, missing or ineligible lineup",()=>{
  const scenarios=[
    [(s,m)=>{}, {...evidence,started:false},/explicitly/],
    [(s,m)=>{}, {...evidence,matchId:null},/explicitly/],
    [(s,m)=>m.deadline="",evidence,/deadline/],
    [(s,m)=>m.deadline=new Date(now+60000).toISOString(),evidence,/deadline/],
    [(s,m)=>m.start="2026-12-19",evidence,/dates/],
    [(s,m)=>s.matches[0].status="live",evidence,/earlier Test/],
    [(s,m)=>delete m.lineups[4],evidence,/saved eligible lineups/i],
    [(s,m)=>m.lineups[4]=[...m.lineups[1]],evidence,/saved eligible lineups/i],
    [(s,m)=>s.draft.status="paused",evidence,/draft/i],
  ];
  for(const [change,proof,reason] of scenarios){
    const {s,m}=setup();change(s,m);const before=structuredClone(s);
    const outcome=autoOpenTest(s,m,proof,now);
    assert.equal(outcome.outcome,"held");assert.match(outcome.message,reason);assert.deepEqual(s,before);
  }
});
test("manual status controls preserve existing score and permission rules; no arbitrary status bypass",()=>{
  const {s,m}=setup(), before=structuredClone(m);
  assert.throws(()=>apply(s,manager(1),{type:"openMatch",match:2},now),/Administrator only/);
  apply(s,admin,{type:"openMatch",match:2},now);
  assert.deepEqual(m,{...before,status:"live"});
  assert.throws(()=>apply(s,admin,{type:"finalise",match:2},now),/every selected player/);
  assert.throws(()=>apply(s,admin,{type:"setStatus",match:2,status:"pending"},now),/Unknown action/);
  for(const id of Object.values(m.lineups).flat())m.stats[id]??=empty();
  apply(s,admin,{type:"finalise",match:2},now);
  apply(s,admin,{type:"reopenMatch",match:2},now);
  assert.equal(m.status,"live");assert.deepEqual(m.lineups,before.lineups);
});
test("Melbourne schedule diagnostics distinguish missed, due, disabled, failed retry and staged slots",()=>{
  const {s,m}=setup();m.slots=["13:00","14:00","20:00"];
  m.attempts["2026-12-18 13:00"]="failed";
  let d=scheduleDiagnostics(s,m,now);
  assert.equal(d.day,"2026-12-18");
  assert.deepEqual(d.slots.map(x=>x.status),["Failed — retry window closed","Due — waiting for cron","Upcoming"]);
  m.attempts["2026-12-18 14:00"]="failed";
  assert.match(scheduleDiagnostics(s,m,now).slots[1].status,/retry eligible/);
  m.attempts["2026-12-18 14:00"]="staged";
  assert.match(scheduleDiagnostics(s,m,now).slots[1].status,/Retrieved/);
  m.auto=false;assert.match(scheduleDiagnostics(s,m,now).reason,/disabled/);
  m.auto=true;m.apiId="";assert.match(scheduleDiagnostics(s,m,now).reason,/No provider/);
  delete m.attempts;assert.doesNotThrow(()=>scheduleDiagnostics(s,m,now));
});
function dbEnv(s){
  const db=new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
  db.prepare("INSERT INTO competition(id,version,data) VALUES(1,0,?)").run(JSON.stringify(s));
  const DB={prepare(sql){return {bind(...args){return {async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}},async first(){return db.prepare(sql).get(...args)}}},async first(){return db.prepare(sql).get()}}}};
  return {db,env:{DB,CRICAPI_KEY:"mock-key",SESSION_SECRET:"test-secret-long-enough-not-for-production",ADMIN_PASSWORD:"test-administrator-password"}};
}
const payload=(p,id="adelaide",started=true)=>({status:"success",data:{id,matchStarted:started,matchEnded:false,scorecard:[{inning:"Australia Inning 1",batting:[{batsman:{name:p.name},r:99}],bowling:[],catching:[]}]}});
test("worker cron checks, fetches once, safely opens Adelaide, stages API scores and persists diagnostics independently of publication",async()=>{
  const at=Date.now(),{s,m,p}=setup(at),before=structuredClone(m);
  const {minute,day}=melbourneClock(new Date(at)), slot=[Math.floor(minute/60),minute%60].map(n=>String(n).padStart(2,"0")).join(":");
  const other=[(Math.floor(minute/60)+12)%24,minute%60].map(n=>String(n).padStart(2,"0")).join(":");
  m.slots=[slot,other].sort();
  const {db,env}=dbEnv(s), original=globalThis.fetch;
  let calls=0;globalThis.fetch=async()=>{calls++;return Response.json(payload(s.players.find(x=>x.id===p)))};
  try{
    await worker.scheduled({scheduledTime:at},env,{});
    await worker.scheduled({scheduledTime:at},env,{});
    assert.equal(calls,1);
    const saved=JSON.parse(db.prepare("SELECT data FROM competition").get().data), x=saved.matches[1];
    assert.equal(x.status,"live");assert.equal(x.review.stats[p][0],99);
    assert.equal(x.stats[p][0],42);assert.deepEqual(x.overrides,before.overrides);assert.deepEqual(x.lineups,before.lineups);
    assert.equal(x.attempts[day+" "+slot],"staged");assert.equal(x.lastFetch.source,"scheduled");assert.equal(x.liveTransition.outcome,"opened");
    assert.equal(saved.scheduler.due,0);assert.equal(visible(saved,manager(1)).scheduler,undefined);assert.equal(visible(saved,manager(1)).matches[1].lastFetch,undefined);
    assert.equal(JSON.stringify(spectatorView(saved)).includes("mock-key"),false);
    assert.equal(spectatorView(saved).matches[1].fixtures[0].homePoints,42);
    apply(saved,admin,{type:"publishReview",match:2});assert.equal(x.stats[p][0],42);assert.equal(x.lastFetch.status,"awaiting review");
  }finally{globalThis.fetch=original;db.close();}
});
test("provider flag must be explicit, ID must match, and non-success cannot confirm start",async()=>{
  const {s,p}=setup(), old=globalThis.fetch;
  try{
    for(const [response,expected] of [
      [payload(s.players.find(x=>x.id===p)),true],
      [payload(s.players.find(x=>x.id===p),"adelaide","true"),false],
      [{status:"success",data:{scorecard:payload(s.players.find(x=>x.id===p)).data.scorecard,matchStarted:true}},false],
    ]){
      globalThis.fetch=async()=>Response.json(response);
      const review=await fetchReview({apiId:"adelaide"},s.players,"mock-key");
      assert.equal(review.provider.started===true&&review.provider.matchId==="adelaide",expected);
    }
    globalThis.fetch=async()=>Response.json(payload(s.players[0],"wrong"));
    await assert.rejects(fetchReview({apiId:"adelaide"},s.players,"mock-key"),/different match ID/);
  }finally{globalThis.fetch=old;}
});
test("actual authenticated UI renders Adelaide status controls in Admin and Scoring, sends existing open action, refreshes public-ready saved state",async()=>{
  const {s,m}=setup(), nodes=new Map(), listeners={};
  const node=()=>({innerHTML:"",textContent:"",style:{},dataset:{},hasAttribute:()=>false});
  const old={fetch:globalThis.fetch,setInterval:globalThis.setInterval,setTimeout:globalThis.setTimeout};
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:key=>key==="fs-token"?"fake-token":null}});
  Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:{getItem:()=>null}});
  globalThis.location={hash:"",search:"",protocol:"https:"};
  globalThis.document={getElementById(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);},querySelector:()=>null,addEventListener(key,fn){listeners[key]=fn;}};
  globalThis.confirm=()=>true;globalThis.setInterval=()=>0;globalThis.setTimeout=()=>0;
  let version=0,calls=[];
  globalThis.fetch=async(path,options)=>{
    calls.push(path);
    if(path==="archive.json")return Response.json([]);
    if(path==="/api/accounts")return Response.json({accounts:[]});
    if(path==="/api/action"){apply(s,admin,JSON.parse(options.body),now);version++;}
    return Response.json({state:visible(s,admin,now),actor:admin,version,serverTime:now});
  };
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const click=(data)=>listeners.click({target:{closest:()=>({...node(),dataset:data})}});
  try{
    await import("../public/app.js");await tick();
    click({tab:"Admin"});await tick();
    listeners.change({target:{...node(),id:"match-select",value:"2"}});
    const html=()=>nodes.get("app").innerHTML;
    assert.match(html(),/Test 2 – Adelaide/);assert.match(html(),/Mark live \/ open Test/);assert.match(html(),/Scheduled fetch diagnostics/);assert.match(html(),/Last scheduler check/);
    click({tab:"Scoring"});assert.match(html(),/Mark live \/ open Test/);assert.match(html(),/Scheduled fetch diagnostics/);
    click({action:JSON.stringify({type:"openMatch",match:2})});await tick();
    assert.equal(m.status,"live");assert.match(html(),/Finalise result/);assert.doesNotMatch(html(),/Mark live \/ open Test/);
    assert.equal(teamScore(s,m,1),42);assert.equal(calls.filter(path=>path==="/api/action").length,1);
  }finally{Object.assign(globalThis,old);for(const k of ["localStorage","sessionStorage","location","document","confirm"])delete globalThis[k];}
});
