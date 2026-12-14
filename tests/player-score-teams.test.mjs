import test from 'node:test';
import assert from 'node:assert/strict';
import {initial, empty, currentFantasyTeam, fantasySelection} from '../src/engine.mjs';
import * as browser from '../public/engine.js';
import {spectatorView} from '../src/spectator.mjs';
function setup(){
  const s=initial();
  s.players=['a','b','c','d'].map(id=>({id,name:`Player ${id}`,country:'AUS',role:'Batter'}));
  s.draft.picks=[{player:'a',team:1},{player:'b',team:2}];
  return s;
}
test('current team follows draft picks before completion and current ownership afterwards, not stale picks',()=>{
  const s=setup();
  assert.equal(currentFantasyTeam(s,'a'),1);assert.equal(currentFantasyTeam(s,'c'),null);
  s.owner={a:3,c:4};
  assert.equal(currentFantasyTeam(s,'a'),3);assert.equal(currentFantasyTeam(s,'b'),null);
  assert.equal(browser.currentFantasyTeam(s,'c'),4);
});
test('selected team is historical while current ownership can change; unselected and free agent remain distinct',()=>{
  const s=setup(),m=s.matches[0];s.owner={a:2,b:1};m.status='final';m.lineups={1:['a']};
  m.stats={a:empty(),b:empty(),c:empty()};m.stats.a[0]=42;m.stats.b[0]=60;m.stats.c[0]=80;
  const before=structuredClone(s), v=spectatorView(s), by=id=>v.players.find(p=>p.name===`Player ${id}`);
  assert.equal(by('a').fantasyTeam,2);assert.deepEqual(by('a').rounds[0].selection,{status:'selected',team:1});
  assert.equal(by('b').fantasyTeam,1);assert.deepEqual(by('b').rounds[0].selection,{status:'not-selected',team:null});
  assert.equal(by('c').fantasyTeam,null);assert.deepEqual(by('c').rounds[0].selection,{status:'not-selected',team:null});
  assert.deepEqual([by('a').points,by('b').points,by('c').points],[42,60,80]);
  assert.deepEqual(browser.fantasySelection(s,m,'a'),{status:'selected',team:1});assert.deepEqual(s,before);
});
test('pending lineup status is never published even after the selection deadline; no pending points leak',()=>{
  const s=setup(),m=s.matches[1];s.owner={a:1,b:2};m.lineups={1:['a']};m.deadline='2026-12-17T00:30:00Z';m.stats={a:[999,...Array(13).fill(0)]};m.review={stats:{a:[999]}};
  for(const now of [Date.parse(m.deadline)-1,Date.parse(m.deadline)+1]){
    const p=spectatorView(s,now).players[0];assert.deepEqual(p.rounds[1].selection,{status:'unreleased',team:null});assert.equal(p.rounds[1].points,null);
    assert.deepEqual(fantasySelection(s,m,'a',now),{status:'unreleased',team:null});
  }
  m.status='live';assert.deepEqual(spectatorView(s).players[0].rounds[1].selection,{status:'selected',team:1});
});
