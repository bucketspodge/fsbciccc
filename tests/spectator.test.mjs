import test from 'node:test';
import assert from 'node:assert/strict';
import {initial, empty, teamScore, ladder} from '../src/engine.mjs';
import {spectatorView} from '../src/spectator.mjs';
import worker from '../src/worker.mjs';
function state(){const s=initial();s.players=[{id:'a',name:'Player A',country:'AUS',role:'Batter',apiId:'secret-provider-id'},{id:'b',name:'Player B',country:'NZ',role:'Bowler'},{id:'c',name:'Player C',country:'NZ',role:'Bowler'}];s.owner={a:1,b:2};s.shortlists={3:['private-shortlist']};s.commissioners={4:['draft']};s.activity=[{message:'private-activity'}];s.trades=[{status:'proposed',message:'private-trade'}];const m=s.matches[0];m.status='live';m.lineups={1:['a'],2:['b']};m.stats={a:empty(),b:empty()};m.stats.a[0]=42;m.stats.b[1]=2;m.stats.b[7]=8;m.review={secret:'uncommitted-review'};m.apiId='secret-match';m.overrides={secret:'manual-override'};s.matches[1].lineups={3:['private-lineup']};s.matches[1].stats={a:empty()};s.matches[1].stats.a[0]=900;return s;}
test('spectator response is a strict projection and never publishes pending data or private state',()=>{const s=state();const before=JSON.stringify(s);const v=spectatorView(s);const raw=JSON.stringify(v);assert.deepEqual(Object.keys(v),['title','teams','matches','standings','players','liveStandings','liveRounds','hasOfficial','lastScorePublishedAt']);for(const key of ['private-shortlist','private-activity','private-trade','private-lineup','secret-provider-id','secret-match','uncommitted-review','manual-override','lineups','commissioners','apiId','overrides','shortlists','900'])assert.ok(!raw.includes(key),key);assert.equal(v.matches[0].fixtures[0].homePoints,42);assert.equal(v.matches[1].fixtures[0].homePoints,null);assert.equal(v.players[0].rounds[1].points,null);assert.equal(JSON.stringify(s),before);});
test('leaderboard includes undrafted players, both innings, zero and missing records distinctly',()=>{const s=state();s.matches[0].stats.c=empty();s.matches[2].status='final';s.matches[2].stats={c:empty()};s.matches[2].stats.c[8]=1;const v=spectatorView(s);assert.equal(v.players.length,3);assert.equal(v.players[1].points,48);assert.equal(v.players[1].wickets,2);assert.equal(v.players[2].points,20);assert.equal(v.players[2].rounds[0].points,0);assert.equal(v.players[2].rounds[1].points,null);assert.equal(v.players[0].runs,42);});
test('public fixtures and ladder use existing rules; percentage infinity is explicit',()=>{const s=state();s.matches[0].status='final';s.matches[0].stats.b=empty();const v=spectatorView(s);assert.equal(v.matches[0].fixtures[0].homePoints,teamScore(s,s.matches[0],1));assert.equal(v.standings[0].id,ladder(s)[0].id);assert.equal(v.standings[0].points,2);assert.equal(v.standings[0].infinitePercentage,true);assert.equal(v.standings[0].percentage,null);assert.equal(v.matches[3].fixtures.length,0);});
test('unauthenticated GET is read-only; no public mutation or initial database write',async()=>{let reads=0;const env={SESSION_SECRET:'test-secret-long-enough-not-for-production',ADMIN_PASSWORD:'test-administrator-password',DB:{prepare(sql){assert.match(sql,/^SELECT version,data/);return {async first(){reads++;return {version:1,data:JSON.stringify(state())}}}}}};const request=(path,method='GET')=>worker.fetch(new Request('https://test.invalid/api/'+path,{method}),env);let r=await request('spectator');assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');assert.equal((await r.json()).players.length,3);assert.equal((await request('spectator','POST')).status,405);assert.equal((await request('action','POST')).status,401);assert.equal((await request('state')).status,401);assert.equal(reads,1);});
test('spectator before competition initialisation returns empty public data without writing',async()=>{const r=await worker.fetch(new Request('https://test.invalid/api/spectator'),{DB:{prepare(sql){assert.match(sql,/^SELECT version,data/);return {async first(){return undefined}}}}});assert.equal(r.status,200);const v=await r.json();assert.equal(v.players.length,0);assert.equal(v.matches.length,4);});

test('published fantasy selections use historical lineup and reconcile with team points, not current owners',()=>{
  const s=state(),m=s.matches[0];
  s.players.push({id:'d',name:'Player D',country:'AUS',role:'Batter'},{id:'e',name:'Player E',country:'NZ',role:'Bowler'});
  m.lineups[1]=['a','c','d','e'];
  m.stats.c=empty();m.stats.d=empty();m.stats.d[10]=2;
  s.owner={a:2,b:2,c:3,d:1,e:4};
  m.review={stats:{a:[9999]}};
  const f=spectatorView(s).matches[0].fixtures[0];
  assert.deepEqual(f.homeSelected.map(p=>[p.name,p.points]),[['Player A',42],['Player C',0],['Player D',10],['Player E',null]]);
  assert.deepEqual(f.awaySelected.map(p=>[p.name,p.points]),[['Player B',48]]);
  assert.equal(f.homeSelected.reduce((sum,p)=>sum+(p.points??0),0),f.homePoints);
  assert.equal(f.awaySelected.reduce((sum,p)=>sum+(p.points??0),0),f.awayPoints);
  assert.deepEqual(Object.keys(f.homeSelected[0]),['name','country','role','points']);
  m.status='final';assert.deepEqual(spectatorView(s).matches[0].fixtures[0].homeSelected,f.homeSelected);
});
test('pending selections stay private both before and after the deadline until opened',()=>{
  const s=state(),m=s.matches[1];m.lineups={1:['a'],3:['b']};m.deadline='2026-12-09T02:20:00Z';
  for(const now of [Date.parse(m.deadline)-1,Date.parse(m.deadline)+1]){
    const f=spectatorView(s,now).matches[1].fixtures[0];
    assert.equal(f.homeSelected,null);assert.equal(f.awaySelected,null);
    assert.equal(f.homePoints,null);assert.equal(f.awayPoints,null);
  }
  m.status='live';const f=spectatorView(s,Date.parse(m.deadline)+1).matches[1].fixtures[0];
  assert.equal(f.homeSelected[0].name,'Player A');assert.equal(f.homeSelected[0].points,900);
});
