import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, apply, order, squad, empty, previousTestPoints, previousLineup, lastTestEvidence, lastTestStatus, playerSeriesPoints, validateBackup, visible } from '../src/engine.mjs';
import * as browser from '../public/engine.js';
import { spectatorView } from '../src/spectator.mjs';
const admin={role:'admin'}, manager=team=>({role:'manager',team});
const now=Date.parse('2026-12-14T03:00:00Z');
const act=(s,a,actor=admin,time=now)=>apply(s,actor,a,time);
function setup(){
 const s=initial(); s.players=Array.from({length:28},(_,i)=>({id:`p${i}`,name:`Player ${i}`,country:i<14?'AUS':'NZ',role:i%2?'Bowler':'Batter'}));
 act(s,{type:'startDraft'}); for(const t of order(s)){
 const role=squad(s,t).length%2?'Bowler':'Batter'; const p=s.players.find(p=>p.role===role&&!s.draft.picks.some(x=>x.player===p.id)); act(s,{type:'pick',team:t,player:p.id},manager(t));
 }
 for(const t of s.teams) act(s,{type:'lineup',match:1,team:t.id,ids:squad(s,t.id).slice(0,4).map(p=>p.id)},manager(t.id));
 act(s,{type:'openMatch',match:1}); for(const id of Object.values(s.matches[0].lineups).flat())s.matches[0].stats[id]=empty();
 Object.assign(s.matches[0],{start:'2026-12-09',end:'2026-12-13'});Object.assign(s.matches[1],{start:'2026-12-17',end:'2026-12-21',deadline:'2026-12-17T00:30:00Z'});
 return s;
}
const finish=s=>act(s,{type:'finalise',match:1});
test('previous finalised Test points distinguish zero, bench and missing, excluding pending reviews',()=>{
 const s=setup();const [a,b]=s.matches;const mine=squad(s,1);a.stats[mine[4].id]=[30,...Array(13).fill(0)];b.review={stats:{[mine[4].id]:[999]}};
 assert.equal(previousTestPoints(s,2,mine[4].id),null);finish(s);
 assert.equal(previousTestPoints(s,2,mine[0].id),0);assert.equal(previousTestPoints(s,2,mine[4].id),30);assert.equal(previousTestPoints(s,2,mine[5].id),null);
 assert.equal(browser.previousTestPoints(visible(s,manager(1),now),2,mine[4].id),30);assert.equal(playerSeriesPoints(s,mine[4].id),30);
});
test('latest finalised appearances supersede stale imported XIs; unknown and substitute are not official played',()=>{
 const s=setup();const p=squad(s,1)[0];s.lastTestXI={[p.country]:{country:p.country,date:'2026-10-27',match:'Earlier match',xi:[p.name]}};
 assert.equal(lastTestEvidence(s,p,2).status,'played');finish(s);assert.equal(lastTestEvidence(s,p,2).status,'unknown');
 s.matches[0].appearances[p.id]='inferred';assert.equal(lastTestEvidence(s,p,2).status,'inferred');assert.equal(lastTestStatus(s,p),'unknown');
 s.matches[0].appearanceOverrides[p.id]='substitute';assert.equal(lastTestEvidence(s,p,2).status,'substitute');assert.equal(lastTestStatus(s,p),'not-played');
 s.matches[0].appearanceOverrides[p.id]='played';assert.equal(browser.lastTestEvidence(visible(s,manager(1),now),p,2).status,'played');
});
test('same-date imported XI can resolve evidence, but cannot override explicit human unknown or confirmed status',()=>{
 const s=setup(); const p=squad(s,1)[0]; finish(s);s.lastTestXI={[p.country]:{country:p.country,date:'2026-12-09',match:'Perth XI',xi:[p.name]}};
 assert.equal(lastTestEvidence(s,p,2).status,'played');s.matches[0].appearanceOverrides[p.id]='unknown';
 assert.equal(lastTestEvidence(s,p,2).status,'unknown');assert.equal(browser.lastTestEvidence(visible(s,manager(1),now),p,2).status,'unknown');
 s.matches[0].appearanceOverrides[p.id]='not-played';assert.equal(lastTestEvidence(s,p,2).status,'not-played');
});
test('previous lineup is a read-only suggestion and checks ownership and loan eligibility',()=>{
 const s=setup();finish(s);const ids=s.matches[0].lineups[1];const before=structuredClone(s);assert.deepEqual(previousLineup(s,2,1).ids,ids);assert.ok(previousLineup(s,2,1).valid);assert.deepEqual(s,before);
 s.owner[ids[0]]=2;assert.equal(previousLineup(s,2,1).valid,false);s.owner[ids[0]]=1;
 s.trades=[{loan:true,status:'accepted',loanMatch:3,give:[ids[0]],get:[]}];assert.equal(previousLineup(s,2,1).valid,false);
});
test('submission timestamps are recorded privately, preserved for own team, hidden publicly, and rejected after deadline',()=>{
 const s=setup();finish(s);const ids=s.matches[0].lineups[1];act(s,{type:'lineup',match:2,team:1,ids},manager(1));
 assert.equal(s.matches[1].lineupSubmittedAt[1],new Date(now).toISOString());assert.equal(visible(s,manager(2),now).matches[1].lineupSubmittedAt[1],undefined);assert.equal(visible(s,manager(1),now).matches[1].lineupSubmittedAt[1],new Date(now).toISOString());assert.ok(!JSON.stringify(spectatorView(s,now)).includes('lineupSubmittedAt'));
 assert.throws(()=>act(s,{type:'lineup',match:2,team:1,ids},manager(1),Date.parse(s.matches[1].deadline)),/deadline passed/);
 assert.doesNotThrow(()=>validateBackup({format:'fsbciccc-backup-v1',state:s}));
});
test('availability is advisory, scoped per Test, permission checked, clearable, and backup validated',()=>{
 const s=setup();finish(s);const id=squad(s,1)[0].id;const a={type:'playerAvailability',match:2,player:id,status:'injured',note:'Reported by team'};
 assert.throws(()=>act(s,a,manager(1)),/Administrator only/);act(s,{type:'commissionerPermissions',team:4,permissions:['players']});act(s,a,manager(4));
 assert.equal(visible(s,manager(1),now).matches[1].availability[id].status,'injured');assert.equal(s.matches[2].availability,undefined);
 assert.throws(()=>act(s,{...a,match:1}),/pending Tests/);assert.throws(()=>act(s,{...a,status:'fake'}),/Invalid availability/);assert.throws(()=>act(s,{...a,note:'x'.repeat(241)}),/240/);
 act(s,{type:'lineup',match:2,team:1,ids:s.matches[0].lineups[1]},manager(1));assert.doesNotThrow(()=>validateBackup({format:'fsbciccc-backup-v1',state:s}));
 act(s,{...a,status:'unknown'},manager(4));assert.equal(s.matches[1].availability[id],undefined);
});
