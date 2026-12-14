import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,empty,playerSeriesPoints,visible} from '../src/engine.mjs';
import {playerSeriesPoints as browserPoints} from '../public/engine.js';
import {spectatorView} from '../src/spectator.mjs';
function setup(){
  const s=initial();
  s.players=[{id:'p1',name:'Player 1',country:'AUS',role:'Batter'},{id:'p2',name:'Player 2',country:'NZ',role:'Bowler'},{id:'p3',name:'Player 3',country:'NZ',role:'Batter'}];
  return s;
}
function record(m,id,runs,catches=0){const a=empty();a[0]=runs;a[3]=catches;m.stats[id]=a;}
test('series points include all published performances, including bench and substitute points, across Tests',()=>{
  const s=setup(); const [a,b,c,d]=s.matches;
  a.status='final'; b.status='live'; d.status='final';
  a.lineups={1:['p2']}; b.lineups={1:['p2']};
  record(a,'p1',40,1); record(b,'p1',0,1); record(d,'p1',10);
  b.appearances={p1:'substitute'};
  record(c,'p1',999); b.review={stats:{p1:[999]}};
  const before=structuredClone(s);
  assert.equal(playerSeriesPoints(s,'p1'),60);
  assert.equal(browserPoints(visible(s,{role:'manager',team:1}),'p1'),60);
  assert.equal(spectatorView(s).players.find(p=>p.name==='Player 1').points,60);
  assert.deepEqual(s,before);
});
test('no recorded scores are distinct from recorded zero; pending reviews are excluded',()=>{
  const s=setup(); s.matches[0].status='live'; record(s.matches[0],'p2',0);
  s.matches[0].review={stats:{p1:[50]}}; record(s.matches[1],'p1',75);
  assert.equal(playerSeriesPoints(s,'p1'),null);
  assert.equal(playerSeriesPoints(s,'p2'),0);
  assert.equal(playerSeriesPoints(s,'p3'),null);
  record(s.matches[0],'p2',12); assert.equal(playerSeriesPoints(s,'p2'),12);
});
test('series totals follow player identity, not current ownership or selected Test',()=>{
  const s=setup(); s.matches[0].status='final'; record(s.matches[0],'p1',81);
  s.matches[0].lineups={1:['p1']}; s.matches[1].lineups={2:['p1']};
  assert.equal(browserPoints(s,'p1'),81);
  s.matches[1].status='live'; record(s.matches[1],'p1',3,1);
  assert.equal(browserPoints(s,'p1'),89);
});
