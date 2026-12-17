import test from 'node:test';
import assert from 'node:assert/strict';
import {initial, apply, order, squad, empty, teamScore, validateBackup, commissionerPermissions, ladder} from '../src/engine.mjs';
import {spectatorView} from '../src/spectator.mjs';
import * as browser from '../public/engine.js';
const admin={role:'admin'}, manager=team=>({role:'manager',team});
const start=Date.parse('2026-12-08T08:00:00Z'), live=Date.parse('2026-12-17T00:36:00Z');
const act=(s,a,actor=admin,time=start)=>apply(s,actor,a,time);
function setup(){
 const s=initial();s.players=Array.from({length:28},(_,i)=>({id:`p${i}`,name:`Player ${i}`,country:i<14?'AUS':'NZ',role:i%2?'Bowler':'Batter'}));
 act(s,{type:'startDraft'});for(const t of order(s)){const p=s.players.find(p=>p.role===(squad(s,t).length%2?'Bowler':'Batter')&&!s.draft.picks.some(x=>x.player===p.id));act(s,{type:'pick',team:t,player:p.id},manager(t));}
 for(const round of [1,2]){for(const t of s.teams)act(s,{type:'lineup',match:round,team:t.id,ids:squad(s,t.id).slice(0,4).map(p=>p.id)},manager(t.id));act(s,{type:'openMatch',match:round});const m=s.matches[round-1];for(const id of Object.values(m.lineups).flat())m.stats[id]=empty();if(round===1)act(s,{type:'finalise',match:round});}
 const m=s.matches[1],before=[...m.lineups[1]],replacement=squad(s,1)[4].id,ids=[replacement,...before.slice(1)];m.stats[before[0]][0]=10;m.stats[replacement]=empty();m.stats[replacement][0]=30;
 return {s,m,before,ids,a:{type:'lineupOverride',match:2,team:1,before,ids,reason:'Agreed late injury replacement'}};
}
test('admin can correct the live Test only; published scores and public selections recalculate without altering stats or other lineups',()=>{
 const {s,m,a,ids,before}=setup();const prior=structuredClone(s.matches[0]),other=structuredClone(m.lineups[2]),stats=structuredClone(m.stats),owners=structuredClone(s.owner),official=ladder(s);assert.equal(teamScore(s,m,1),10);
 act(s,a,admin,live);assert.deepEqual(m.lineups[1],ids);assert.equal(teamScore(s,m,1),30);assert.equal(m.status,'live');assert.deepEqual(m.stats,stats);assert.deepEqual(m.lineups[2],other);assert.deepEqual(s.matches[0],prior);assert.deepEqual(s.owner,owners);assert.deepEqual(ladder(s),official);assert.equal(m.lineupSubmittedAt[1],new Date(live).toISOString());assert.match(s.activity[0].message,/LOCKED LINEUP OVERRIDE.*Agreed late injury replacement/);assert.ok(s.activity[0].message.includes(s.players.find(p=>p.id===before[0]).name));assert.equal(s.activity[0].actor,'Administrator');
 const f=spectatorView(s,live).matches[1].fixtures.find(f=>f.home===1||f.away===1);assert.ok(spectatorView(s,live).matches[1].fixtures.some(f=>f.homePoints===30||f.awayPoints===30));assert.doesNotThrow(()=>validateBackup({format:'fsbciccc-backup-v1',state:s}));
});
test('managers including commissioners cannot override even their own team; normal live edits remain locked',()=>{const {s,a}=setup();act(s,{type:'commissionerPermissions',team:1,permissions:Object.keys(commissionerPermissions)});for(const actor of [manager(1),manager(2)])assert.throws(()=>act(s,a,actor,live),/Administrator only/);assert.throws(()=>act(s,{...a,type:'lineup'},admin,live),/Test has started/);});
test('override rejects stale lineup, missing reason, invalid or unowned players and finalised or future Tests',()=>{const {s,a,m}=setup();for(const [patch,pattern] of [[{before:[]},/Lineup changed/],[{reason:' '},/reason/],[{ids:a.before},/No lineup changes/],[{ids:[a.ids[0],...a.ids.slice(0,3)]},/four owned/],[{ids:[squad(s,2)[0].id,...a.ids.slice(1)]},/four owned/],[{match:1},/current live/],[{match:3},/current live/]])assert.throws(()=>act(s,{...a,...patch},admin,live),pattern);assert.deepEqual(m.lineups[1],a.before);});
test('browser engine mirrors the administrator override; after-deadline pending admin entry remains supported',()=>{const {s,a}=setup();browser.apply(s,admin,a,live);assert.deepEqual(s.matches[1].lineups[1],a.ids);const m=s.matches[2];m.deadline='2026-12-17T00:30:00Z';assert.throws(()=>act(s,{type:'lineup',match:3,team:1,ids:a.ids},manager(1),live),/deadline passed/);act(s,{type:'lineup',match:3,team:1,ids:a.ids},admin,live);assert.deepEqual(m.lineups[1],a.ids);});
