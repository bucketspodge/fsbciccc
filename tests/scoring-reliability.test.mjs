import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseScorecard,fetchReview,due} from '../src/provider.mjs';
import {initial,apply,empty,score,appearanceStatus,validateBackup,visible} from '../src/engine.mjs';
import {spectatorView} from '../src/spectator.mjs';
const admin={role:'admin',team:null};
const action=(s,a,actor=admin)=>apply(s,actor,a);
const actual=JSON.parse(readFileSync(new URL('./fixtures/nz-ind-completed-test.json',import.meta.url),'utf8'));
const samplePlayers=actual.data.scorecard[0].batting.map((b,i)=>({id:'nz'+i,name:b.batsman.name,apiId:'',country:'NZ',role:'Batter'}));
const expected={'Tom Latham':77,'Devon Conway':87,'Henry Nicholls':43,'Rachin Ravindra':120,'Daryl Mitchell':107,'Tom Blundell':123,'Glenn Phillips':46,'Nathan Smith':71,'Kyle Jamieson':89,'Matt Henry':54,'Jacob Duffy':32};
test('actual supplied international Test: all four innings, all NZ scores, no mapped player flags, no API credential',()=>{
 assert.equal(Object.hasOwn(actual,'apikey'),false);assert.equal(actual.data.scorecard.length,4);
 const r=parseScorecard(actual,samplePlayers);assert.deepEqual(r.blocking,[]);assert.deepEqual(r.flagged,{});
 for(const p of samplePlayers){assert.equal(score(r.stats[p.id],initial().weights),expected[p.name],p.name);assert.equal(r.appearances[p.id],'inferred');}
 assert.equal(r.stats.nz3[0],0);assert.equal(r.stats.nz3[7],120);
 assert.equal(r.stats.nz8[1],1);assert.equal(r.stats.nz8[2],3);
});
const pool=[{id:'a',name:'Bat A',country:'AUS',role:'Batter'},{id:'b',name:'Bowler B',country:'NZ',role:'Bowler'},{id:'c',name:'Reserve C',country:'NZ',role:'Batter'},{id:'d',name:'Fielder D',country:'NZ',role:'Batter'},{id:'e',name:'Zero E',country:'NZ',role:'Bowler'},{id:'f',name:'Unused F',country:'NZ',role:'Batter'}];
const subCard={data:{scorecard:[{inning:'Australia Inning 1',batting:[{batsman:{name:'Bat A'},r:0,dismissal:'catch',bowler:{name:'Bowler B'},catcher:{name:'Reserve C'},'dismissal-text':'c sub (Reserve C) b Bowler B'}],bowling:[{bowler:{name:'Bowler B'},w:1},{bowler:{name:'Zero E'},w:0}],catching:[{catcher:{name:'sub (Reserve C)'},catch:1},{catcher:{name:'Fielder D'},catch:1}]}]}};
test('substitute catch counted once; fielding-only is not playing evidence; zero wicket bowler and zero run batter inferred',()=>{
 const r=parseScorecard(subCard,pool);assert.deepEqual(r.blocking,[]);assert.deepEqual(r.flagged,{});
 assert.equal(score(r.stats.c,initial().weights),5);assert.equal(r.appearances.c,'substitute');
 assert.equal(score(r.stats.d,initial().weights),5);assert.equal(r.appearances.d,undefined);
 assert.equal(r.appearances.a,'inferred');assert.equal(r.appearances.b,'inferred');assert.equal(r.appearances.e,'inferred');assert.deepEqual(r.stats.e,empty());assert.equal(r.stats.f,undefined);
 const fallback=structuredClone(subCard);fallback.data.scorecard[0].catching=[];assert.equal(parseScorecard(fallback,pool).stats.c[3],1);
});
test('manual appearance overrides independent of score, retained after repeated imports; public counts separate; pending data private',()=>{
 const s=initial();s.players=pool;const m=s.matches[0];m.status='live';m.review=parseScorecard(subCard,pool);action(s,{type:'publishReview',match:1});
 assert.equal(appearanceStatus(m,'c'),'substitute');assert.equal(appearanceStatus(m,'d'),'unknown');
 action(s,{type:'appearance',match:1,player:'f',status:'played'});action(s,{type:'appearance',match:1,player:'d',status:'substitute'});
 action(s,{type:'appearance',match:1,player:'a',status:'played'});
 m.review=parseScorecard(subCard,pool);action(s,{type:'publishReview',match:1});
 assert.equal(score(m.stats.c,s.weights),5);assert.equal(appearanceStatus(m,'f'),'played');assert.equal(appearanceStatus(m,'d'),'substitute');assert.equal(appearanceStatus(m,'a'),'played');assert.equal(m.stats.f,undefined);
 const player=id=>spectatorView(s).players.find(p=>p.name===pool.find(p=>p.id===id).name);
 assert.equal(player('c').confirmedTests,0);assert.equal(player('c').inferredTests,0);assert.equal(player('c').points,5);
 assert.equal(player('f').confirmedTests,1);assert.equal(player('f').points,null);assert.equal(player('b').inferredTests,1);
 s.matches[1].appearanceOverrides={a:'played'};assert.equal(player('a').confirmedTests,1);
 assert.equal(visible(s,{role:'manager',team:1}).matches[0].appearanceOverrides,undefined);
 assert.throws(()=>action(s,{type:'appearance',match:1,player:'a',status:'not-played'},{role:'manager',team:1}),/Administrator only/);
 s.commissioners={4:['scoring']};action(s,{type:'appearance',match:1,player:'a',status:'auto'},{role:'manager',team:4});assert.equal(appearanceStatus(m,'a'),'inferred');
});
test('appearance records validate in backwards-compatible backups',()=>{
 const s=initial();s.players=pool;const m=s.matches[0];m.appearances={a:'inferred'};m.appearanceOverrides={c:'substitute'};
 const wrap=state=>({format:'fsbciccc-backup-v1',state});assert.ok(validateBackup(wrap(s)));
 delete m.appearances;delete m.appearanceOverrides;assert.ok(validateBackup(wrap(s)));
 m.appearanceOverrides={a:'fake'};assert.throws(()=>validateBackup(wrap(s)),/appearanceOverrides/);
});
test('schedule can be enabled and disabled after opening without changing match settings or lineups',()=>{
 const s=initial();let m=s.matches[0];Object.assign(m,{status:'live',start:'2026-12-09',end:'2026-12-13',apiId:'test-match',slots:['15:30','18:00','21:30'],lineups:{1:['a']}});const before=structuredClone(m);
 action(s,{type:'scheduleEnabled',match:1,enabled:true});assert.deepEqual(m,{...before,auto:true});assert.equal(due(s,new Date('2026-12-09T04:30:00Z')).length,1);
 action(s,{type:'scheduleEnabled',match:1,enabled:false});assert.deepEqual(m,before);
 assert.throws(()=>action(s,{type:'scheduleEnabled',match:1,enabled:true},{role:'manager',team:1}),/Administrator only/);
 assert.throws(()=>action(s,{type:'scheduleEnabled',match:2,enabled:true}),/require dates/);
});
test('runouts remain flagged rather than being assumed direct; no bowling wicket',()=>{
 const p=structuredClone(subCard);p.data.scorecard[0].batting=[{batsman:{name:'Bat A'},r:4,dismissal:'runout',bowler:{name:'Reserve C'},catcher:{name:'Reserve C'}}];p.data.scorecard[0].bowling=[];p.data.scorecard[0].catching=[{catcher:{name:'Reserve C'},runout:1}];
 const r=parseScorecard(p,pool);assert.equal(r.stats.c[1],0);assert.equal(r.stats.c[2],0);assert.equal(r.stats.c[5],0);assert.ok(r.flagged.c);
});
test('provider ID mismatch flagged rather than silently assigning player scores',()=>{
 const p=structuredClone(subCard);p.data.scorecard[0].batting[0].batsman.id='wrong';const players=structuredClone(pool);players[0].apiId='correct';const r=parseScorecard(p,players);assert.ok(r.flagged.a);assert.equal(r.stats.a,undefined);
});
test('missing scorecard and different match ID return safe failure without echoing API key',async()=>{
 const original=globalThis.fetch;try{
 globalThis.fetch=async()=>Response.json({status:'failure',reason:'ERR: Scorecard 123 not found',apikey:'fake-secret'});
 await assert.rejects(()=>fetchReview({apiId:'123'},pool,'fake-secret'),/Scorecard not available yet/);
 globalThis.fetch=async()=>Response.json({status:'success',data:{id:'different'}});
 await assert.rejects(()=>fetchReview({apiId:'123'},pool,'fake-secret'),/different match ID/);
 }finally{globalThis.fetch=original;}
});
