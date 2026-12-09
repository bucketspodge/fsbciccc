import test from 'node:test';
import assert from 'node:assert/strict';
import {initial, apply, empty, validateBackup, lastTestStatus, score} from '../src/engine.mjs';
import {parseScorecard, fetchReview} from '../src/provider.mjs';
const admin={role:'admin'}, mitch={role:'manager',team:4};
const pool=()=>[
 {id:'smith',name:'Steve Smith',country:'AUS',role:'Batter',apiId:''},
 {id:'will',name:"Will O'Rourke",country:'NZ',role:'Bowler',apiId:''},
 {id:'renshaw',name:'Matthew Renshaw',country:'AUS',role:'Batter',apiId:''},
 {id:'reserve',name:'Reserve Fielder',country:'NZ',role:'Batter',apiId:''}
];
const card=()=>({status:'success',data:{id:'perth',scorecard:[{inning:'Australia Inning 1',batting:[
 {batsman:{id:'smith-api',name:'Steven Smith'},r:45,dismissal:'bowled',bowler:{id:'will-api',name:'William ORourke'}},
 {batsman:{name:'Matt Renshaw'},r:25,dismissal:'catch',bowler:{id:'will-api',name:"William O'Rourke"},catcher:{name:'Reserve Fielder'},'dismissal-text':'c sub (Reserve Fielder) b W O Rourke'}
],bowling:[{bowler:{id:'will-api',name:'William ORourke'},w:2}],catching:[{catcher:{name:'sub (Reserve Fielder)'},catch:1}]}]}});
const edit=(s,id,extra={},actor=admin)=>apply(s,actor,{type:'editPlayer',player:id,name:s.players.find(p=>p.id===id).name,...extra});
test('actual reported API name spellings match existing players; dismissal types and substitute scoring retained',()=>{
 const s=initial();s.players=pool();const r=parseScorecard(card(),s.players);
 assert.deepEqual(r.warnings,[]);assert.deepEqual(r.flagged,{});assert.deepEqual(r.blocking,[]);
 assert.equal(score(r.stats.smith,s.weights),45);assert.equal(score(r.stats.will,s.weights),35);assert.equal(score(r.stats.renshaw,s.weights),25);assert.equal(score(r.stats.reserve,s.weights),5);
 assert.equal(r.appearances.reserve,'substitute');assert.equal(r.appearances.will,'inferred');assert.equal(r.appearances.smith,'inferred');
 assert.equal(s.players[0].name,'Steve Smith');assert.equal(s.players[1].name,"Will O'Rourke");
});
test('mocked provider fetch stages both previously unmatched records with no external request',async()=>{
 const old=globalThis.fetch;let calls=0;try{globalThis.fetch=async()=>{calls++;return Response.json(card())};const r=await fetchReview({apiId:'perth'},pool(),'fake-key');assert.equal(calls,1);assert.ok(r.stats.smith);assert.ok(r.stats.will);assert.deepEqual(r.warnings,[]);}finally{globalThis.fetch=old;}
});
test('custom alias and ID are persistent; conflicts and duplicate IDs are withheld',()=>{
 const s=initial();s.players=pool();edit(s,'smith',{aliases:['S P Smith'],apiId:'smith-api'});
 let c=card();c.data.scorecard[0].batting[0].batsman.name='S P Smith';assert.equal(parseScorecard(c,s.players).stats.smith[0],45);
 c.data.scorecard[0].batting[0].batsman.id='wrong';assert.ok(parseScorecard(c,s.players).flagged.smith);
 c=card();c.data.scorecard[0].batting[0].batsman.name='Matt Renshaw';let r=parseScorecard(c,s.players);assert.ok(r.flagged.smith);assert.ok(r.flagged.renshaw);
 s.players[1].apiId='smith-api';r=parseScorecard(card(),s.players);assert.ok(r.flagged.smith);assert.ok(r.flagged.will);
});
test('rename keeps ID, draft, selections, career, published stats, manual overrides and appearance records',()=>{
 const s=initial();s.players=pool();s.draft.status='complete';s.draft.picks=[{team:1,player:'smith'}];s.shortlists={4:['smith']};let m=s.matches[0];m.status='live';m.lineups={1:['smith']};m.stats.smith=empty();m.stats.smith[0]=55;m.overrides.smith=[0];m.appearanceOverrides={smith:'played'};m.review=parseScorecard(card(),s.players);s.lastTestXI={AUS:{xi:['Steve Smith']}};s.players[0].career={tests:100};
 const old=structuredClone({draft:s.draft,shortlists:s.shortlists,stats:m.stats,lineups:m.lineups,overrides:m.overrides,appearances:m.appearanceOverrides});
 edit(s,'smith',{name:'S. Smith',aliases:['SP Smith']});assert.equal(s.players[0].id,'smith');assert.ok(s.players[0].aliases.includes('Steve Smith'));assert.equal(lastTestStatus(s,s.players[0]),'played');assert.equal(s.players[0].career.tests,100);assert.equal(m.review,null);
 assert.deepEqual({draft:s.draft,shortlists:s.shortlists,stats:m.stats,lineups:m.lineups,overrides:m.overrides,appearances:m.appearanceOverrides},old);
 assert.throws(()=>edit(s,'smith',{role:'Bowler'}),/locked/);
});
test('player edits and alias mapping require appropriate permissions; duplicates and invalid values rejected',()=>{
 const s=initial();s.players=pool();assert.throws(()=>edit(s,'smith',{aliases:['S P Smith']},mitch),/Administrator only/);apply(s,admin,{type:'commissionerPermissions',team:4,permissions:['players']});edit(s,'smith',{aliases:['S P Smith'],apiId:'smith-api'},mitch);
 assert.throws(()=>edit(s,'will',{aliases:['Steven Smith']}),/another player/);assert.throws(()=>edit(s,'will',{apiId:'smith-api'}),/another player/);assert.throws(()=>edit(s,'will',{aliases:['!!!']}),/Invalid alternative/);
 const m=s.matches[0];m.review={warnings:['Not in player pool (ignored): W O Rourke']};m.stats.smith=empty();m.stats.smith[0]=45;const a={type:'mapProviderName',match:1,player:'will',alias:'W O Rourke'};
 assert.throws(()=>apply(s,mitch,a),/Administrator only/);apply(s,admin,{type:'commissionerPermissions',team:4,permissions:['players','scoring']});apply(s,mitch,a);assert.equal(m.review,null);assert.equal(m.stats.smith[0],45);assert.ok(s.players[1].aliases.includes('W O Rourke'));assert.throws(()=>apply(s,mitch,a),/no longer current/);
});
test('backup retains custom aliases and rejects invalid alias structures',()=>{
 const s=initial();s.players=pool();edit(s,'smith',{aliases:['S P Smith']});const b={format:'fsbciccc-backup-v1',state:s};assert.deepEqual(validateBackup(b).players[0].aliases,['S P Smith']);s.players[0].aliases='bad';assert.throws(()=>validateBackup(b),/alternative names/);
});
test('repeated fresh imports respect field-level manual overrides, remain cumulative and preserve run-outs',()=>{
 const s=initial();s.players=pool();const m=s.matches[0];m.status='live';apply(s,admin,{type:'stats',match:1,player:'smith',values:[44,0,0,0,0,1,0,...Array(7).fill(0)]});
 for(let i=0;i<2;i++){m.review=parseScorecard(card(),s.players);apply(s,admin,{type:'publishReview',match:1});assert.equal(m.stats.smith[0],44);assert.equal(m.stats.smith[5],1);assert.equal(score(m.stats.will,s.weights),35);assert.equal(m.stats.reserve[3],1);}
});
