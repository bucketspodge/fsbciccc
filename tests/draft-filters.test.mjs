import test from 'node:test';
import assert from 'node:assert/strict';
import { initial } from '../src/engine.mjs';
import { defaultDraftFilters, draftPlayerRows } from '../public/draft-filters.js';
const state = () => {
  const s = initial();
  s.players = [
    {id:'a', name:'Travis Head', country:'AUS', role:'Batter'},
    {id:'b', name:'Alex Carey', country:'AUS', role:'Wicket-keeper / Batter'},
    {id:'c', name:'Will O’Rourke', country:'NZ', role:'Bowler'},
    {id:'d', name:'Glenn Phillips', country:'NZ', role:'All-rounder'},
    {id:'e', name:'Cameron Green', country:'AUS', role:'All-rounder / Batter'},
    {id:'f', name:'Michael Neser', country:'AUS', role:'All-rounder / Bowler'}
  ];
  s.draft.picks = [{team:1,player:'a'},{team:2,player:'c'}];
  return s;
};
const get = (s,f={}) => draftPlayerRows(s,{...defaultDraftFilters(),...f});
const ids = r => r.rows.map(x=>x.player.id);
test('default list groups available players first, then owned players, alphabetical within groups and does not mutate draft state', () => {
  const s=state(), before=structuredClone(s), r=get(s);
  assert.deepEqual(ids(r),['b','e','d','f','a','c']); assert.equal(r.available,4); assert.equal(r.total,6); assert.deepEqual(s,before);
});
test('country, exact speciality and eligibility combine; all-rounders follow engine role rules', () => {
  const s=state();
  assert.deepEqual(ids(get(s,{country:'AUS',eligibility:'B'})),['b','e','a']);
  assert.deepEqual(ids(get(s,{country:'AUS',eligibility:'W'})),['f']);
  assert.deepEqual(ids(get(s,{role:'All-rounder',eligibility:'W'})),['d']);
  assert.deepEqual(ids(get(s,{role:'All-rounder',eligibility:'B'})),['d']);
  assert.deepEqual(ids(get(s,{country:'NZ',role:'Batter'})),[]);
});
test('search recognises country names, case and curly apostrophes', () => {
  const s=state();
  assert.deepEqual(ids(get(s,{search:'NEW ZEALAND',owner:'all'})),['d','c']);
  assert.deepEqual(ids(get(s,{search:"o'rourke",owner:'all'})),['c']);
});
test('ownership and availability update immediately after draft pick, undo or later swap', () => {
  const s=state();
  assert.deepEqual(ids(get(s,{owner:'1'})),['a']);
  assert.deepEqual(ids(get(s,{owner:'owned',sort:'pick'})),['a','c']);
  s.draft.picks.push({team:3,player:'d'});
  assert.equal(get(s).available,3);
  s.draft.picks.pop(); assert.equal(get(s).available,4);
  s.draft.status='complete'; s.owner={a:2,b:1,c:2};
  assert.deepEqual(ids(get(s,{owner:'1'})),['b']);
  assert.deepEqual(ids(get(s,{owner:'available'})),['e','d','f']);
  assert.equal(get(s,{owner:'2',sort:'pick'}).rows[0].pick,1);
});
test('every sort keeps available players first; filters reset to all players', () => {
  const s=state();
  assert.deepEqual(ids(get(s,{owner:'all',sort:'pick'})),['b','e','d','f','a','c']);
  assert.deepEqual(ids(get(s,{owner:'all',sort:'country'})),['b','e','f','d','a','c']);
  const f=defaultDraftFilters(); f.country='NZ'; assert.equal(defaultDraftFilters().country,'');
});

test('a newly picked player drops below every available player; undo restores availability', () => {
  const s=state();
  s.draft.picks.push({team:3,player:'b'});
  for(const sort of ['name','country','role','pick']) {
    const r=get(s,{sort});
    assert.ok(r.rows.slice(0,3).every(x=>x.owner===null));
    assert.ok(r.rows.slice(3).every(x=>x.owner!==null));
    assert.ok(r.rows.find(x=>x.player.id==='b').owner===3);
  }
  s.draft.picks.pop();
  assert.equal(get(s).rows[0].player.id,'b');
  assert.equal(get(s).rows[0].owner,null);
});
