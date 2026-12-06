import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../src/worker.mjs';
import { initial, apply, visible, commissionerPermissions, backupAllowed } from '../src/engine.mjs';
const admin = {role:'admin',team:null}, mitch = {role:'manager',team:4}, matt = {role:'manager',team:3};
const all = Object.keys(commissionerPermissions);
const grant = (s, permissions=all) => apply(s, admin, {type:'commissionerPermissions',team:4,permissions});
const action = (s, actor, type, fields={}) => apply(s,actor,{type,...fields});
const player = {name:'Test Player',country:'AUS',role:'Batter'};
function setup(){
 const db=new DatabaseSync(':memory:'); db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
 const env={DB:{prepare(sql){return {bind(...args){return {async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}},async first(){return db.prepare(sql).get(...args)}}},async first(){return db.prepare(sql).get()}}}},SESSION_SECRET:'test-secret-long-enough-not-for-production',ADMIN_PASSWORD:'test-administrator-password'};
 async function call(path,data,token){const r=await worker.fetch(new Request('https://example.test/api/'+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(data?{body:JSON.stringify(data)}:{})}),env);return {status:r.status,...await r.json()};}
 return {call,db};
}
test('commissioner grants are opt-in, granular, and cannot be assigned by a manager',()=>{
 const s=initial(); assert.throws(()=>action(s,mitch,'addPlayer',player),/Administrator only/);
 grant(s,['players']); action(s,mitch,'addPlayer',player); assert.equal(s.players.length,1); assert.equal(s.activity[0].actor,'Mitch');
 assert.throws(()=>action(s,mitch,'commissionerPermissions',{team:4,permissions:all}),/Administrator only/);
 assert.throws(()=>action(s,mitch,'startDraft'),/Administrator only/);
 assert.throws(()=>grant(s,['admin']),/Invalid permissions/); assert.throws(()=>grant(s,['players','players']),/Invalid permissions/);
 grant(s,[]); assert.throws(()=>action(s,mitch,'addPlayer',{...player,name:'New'}),/Administrator only/);
});
test('full commissioner privileges do not elevate manager ownership or administrator-only functions',()=>{
 const s=initial(); grant(s); action(s,mitch,'addPlayer',player); const p=s.players[0];
 for(const [type,fields] of [['weights',{weights:[1,2,3,4,5,6,7]}],['settings',{}],['importSeries',{}],['removePlayer',{player:p.id}],['slots',{slots:['12:00','17:00']}],['matchSettings',{match:1}],['reverseTrade',{}],['returnLoan',{}]]) assert.throws(()=>action(s,mitch,type,fields),/Administrator only/);
 assert.throws(()=>action(s,mitch,'pick',{team:3,player:p.id}),/Not your team/);
 assert.throws(()=>action(s,mitch,'lineup',{team:3,match:1,ids:[]}),/Not your team/);
 action(s,mitch,'shortlist',{player:p.id,selected:true}); assert.deepEqual(visible(s,mitch).myShortlist,[p.id]);
});
test('scoring access shows review data but preserves private lineups and shortlist',()=>{
 const s=initial(); grant(s,['scoring']); const m=s.matches[0]; m.deadline='2099-01-01T00:00:00Z';m.lineups={3:['private'],4:['own']};m.review={stats:{}};m.apiId='match';s.shortlists={3:['secret']};
 const v=visible(s,mitch);assert.deepEqual(v.matches[0].lineups,{4:['own']});assert.ok(v.matches[0].review);assert.equal(v.matches[0].apiId,'match');assert.equal(v.shortlists,undefined);assert.equal(v.commissioners,undefined);assert.equal(visible(s,matt).matches[0].review,undefined);
});
test('commissioner deadline privileges cannot reveal already locked selections or open a Test early',()=>{
 const s=initial();grant(s);const now=Date.parse('2026-12-06T00:00:00Z');const m=s.matches[0];m.start='2026-12-09';m.deadline='2026-12-09T02:20:00Z';
 assert.throws(()=>apply(s,mitch,{type:'openMatch',match:1},now),/only after/);
 assert.throws(()=>apply(s,mitch,{type:'selectionDeadline',match:1,deadline:'2026-12-10T01:00:00Z'},now),/start date/);
 apply(s,mitch,{type:'selectionDeadline',match:1,deadline:'2026-12-09T02:00:00Z'},now);
 assert.equal(m.deadline,'2026-12-09T02:00:00Z');
 assert.throws(()=>apply(s,mitch,{type:'selectionDeadline',match:1,deadline:'2026-12-09T03:00:00Z'},Date.parse('2026-12-09T02:10:00Z')),/passed deadline/);
});
test('backup privilege never exposes private third-party selections and trades',()=>{
 const s=initial();grant(s,['backup']);assert.ok(backupAllowed(s,mitch));s.matches[0].lineups={3:['private']};assert.equal(backupAllowed(s,mitch),false);assert.ok(backupAllowed(s,admin));s.matches[0].lineups={4:['own']};s.trades=[{from:1,to:2,status:'proposed'}];assert.equal(backupAllowed(s,mitch),false);s.trades[0].status='accepted';assert.ok(backupAllowed(s,mitch));
});
test('authenticated worker enforces grants and revocation on existing tokens; backups cannot restore permissions',async()=>{
 const {call,db}=setup();const a=(await call('login',{account:'admin',password:'test-administrator-password'})).token;
 const invite=await call('invite',{team:4},a);const mt=(await call('register',{team:4,invite:invite.invite,password:'mitch-test-password-long'})).token;
 const invoke=(type,fields={},token=mt)=>call('action',{type,...fields},token);
 assert.equal((await invoke('addPlayer',player)).status,400);assert.equal((await call('export',null,mt)).status,403);
 assert.equal((await invoke('commissionerPermissions',{team:4,permissions:all},a)).status,200);
 let result=await call('state',null,mt);assert.deepEqual(result.actor.permissions,all);assert.equal(result.actor.role,'manager');assert.equal(result.state.commissioners,undefined);
 assert.equal((await invoke('addPlayer',player)).status,200);assert.equal((await invoke('stats',{match:1,player:(await call('state',null,mt)).state.players[0].id,values:Array(14).fill(1)})).status,200);
 assert.equal((await invoke('commissionerPermissions',{team:4,permissions:all})).status,400);assert.equal((await invoke('weights',{weights:[0,0,0,0,0,0,0]})).status,400);
 assert.equal((await call('accounts',null,mt)).status,403);assert.equal((await call('invite',{team:3},mt)).status,403);assert.equal((await call('setup-search',{query:'cricket'},mt)).status,403);assert.equal((await call('restore',{backup:{}},mt)).status,403);
 const backup=await call('export',null,mt);assert.equal(backup.status,200);assert.equal(backup.state.commissioners,undefined);assert.equal(backup.state.shortlists,undefined);
 assert.equal((await invoke('commissionerPermissions',{team:4,permissions:[]},a)).status,200);
 assert.equal((await invoke('addPlayer',{...player,name:'Blocked'})).status,400);assert.equal((await invoke('fetch',{match:1})).status,403);assert.equal((await call('export',null,mt)).status,403);
 backup.state.commissioners={4:all};assert.equal((await call('restore',{backup},a)).status,200);assert.deepEqual((await call('state',null,mt)).actor.permissions,[]);
 const raw=JSON.parse(db.prepare('SELECT data FROM competition WHERE id=1').get().data);assert.deepEqual(raw.commissioners,{});assert.ok(raw.activity.some(x=>x.actor==='Mitch'&&x.message.includes('statistics')));
});
