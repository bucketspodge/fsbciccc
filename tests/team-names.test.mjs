import test from 'node:test';
import assert from 'node:assert/strict';
import {initial, apply, order, squad, ladder, visible, validateBackup, teamScore} from '../src/engine.mjs';
const admin={role:'admin'}, manager=team=>({role:'manager',team});
const names=['Ben','Rodney','Matt','Mitch'];
const rename=(s,actor,team,name)=>apply(s,actor,{type:'renameTeam',team,name});
const batch=(s,actor,names)=>apply(s,actor,{type:'teamNames',names});
const settings=s=>({type:'settings',title:s.title,squadSize:6,order:[1,2,3,4],mode:'snake'});
const createDraft=()=>{let s=initial();s.players=Array.from({length:28},(_,i)=>({id:'p'+i,name:'Player '+i,country:i<14?'AUS':'NZ',role:i%2?'Bowler':'Batter',apiId:''}));apply(s,admin,{type:'startDraft'});return s;};
test('fresh teams use manager names; independent admin names work before, during and after draft',()=>{
 let s=initial();assert.deepEqual(s.teams.map(t=>t.name),names);
 for(const phase of ['setup','live','paused','complete']){s.draft.status=phase;batch(s,admin,['Blue','Orange','Yellow','Red']);batch(s,admin,names);assert.deepEqual(s.teams.map(t=>t.name),names);}
 assert.throws(()=>apply(s,admin,settings(s)),/Settings locked/);
});
test('names-only controls cannot edit draft settings or rename another manager, including a commissioner',()=>{
 let s=initial();apply(s,admin,{type:'commissionerPermissions',team:4,permissions:['draft','players','scoring','tests','backup','deadlines']});
 assert.throws(()=>rename(s,manager(4),4,'Red'),/after the draft/);
 s.draft.status='complete';
 assert.throws(()=>rename(s,manager(4),1,'Blue'),/Not your team/);
 assert.throws(()=>batch(s,manager(4),names),/Administrator only/);
 assert.throws(()=>rename(s,{role:'unknown',team:4},4,'Red'),/Manager account required/);
 assert.throws(()=>rename(s,manager(4),4,' ben '),/unique/);
 assert.throws(()=>rename(s,manager(4),4,'   '),/Invalid text/);
 assert.throws(()=>rename(s,manager(4),4,'x'.repeat(101)),/Invalid text/);
 const before=structuredClone(s);assert.throws(()=>batch(s,admin,['A','B','C','a']),/unique/);assert.deepEqual(s,before);
});
test('completed draft, selections, stats, colours, shortlists, privileges and scores survive renaming',()=>{
 let s=createDraft();for(const t of order(s)){const want=squad(s,t).length%2?'Bowler':'Batter';const p=s.players.find(p=>p.role===want&&!s.draft.picks.some(x=>x.player===p.id));apply(s,manager(t),{type:'pick',team:t,player:p.id});}
 assert.equal(s.draft.status,'complete');for(const t of [1,2,3,4])apply(s,manager(t),{type:'lineup',team:t,match:1,ids:squad(s,t).slice(0,4).map(p=>p.id)});
 apply(s,admin,{type:'commissionerPermissions',team:4,permissions:['draft']});s.shortlists={4:[s.players[0].id]};
 apply(s,admin,{type:'openMatch',match:1});apply(s,admin,{type:'stats',match:1,player:squad(s,4)[0].id,values:Array(14).fill(1)});
 const before=structuredClone(s), points=teamScore(s,s.matches[0],4), positions=ladder(s).map(t=>t.id);
 rename(s,manager(4),4,'  Red XI  ');assert.equal(s.teams[3].name,'Red XI');assert.equal(s.activity[0].actor,'Mitch');assert.match(s.activity[0].message,/Renamed Mitch to Red XI/);
 assert.equal(visible(s,manager(1)).teams[3].name,'Red XI');assert.equal(teamScore(s,s.matches[0],4),points);assert.deepEqual(ladder(s).map(t=>t.id),positions);
 assert.deepEqual({...s,teams:before.teams,activity:before.activity},before);assert.deepEqual(s.teams.map(t=>[t.id,t.color]),before.teams.map(t=>[t.id,t.color]));
 const backup={format:'fsbciccc-backup-v1',state:s};assert.doesNotThrow(()=>validateBackup(backup));
});
test('series settings without names leave existing names intact and legacy names remain accepted',()=>{
 let s=initial();batch(s,admin,['Blue','Orange','Yellow','Red']);apply(s,admin,settings(s));assert.deepEqual(s.teams.map(t=>t.name),['Blue','Orange','Yellow','Red']);apply(s,admin,{...settings(s),names});assert.deepEqual(s.teams.map(t=>t.name),names);
});
