import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,apply,empty,appearanceStatus,appearanceXIChoices,validateBackup,visible} from '../src/engine.mjs';
import {readFileSync} from 'node:fs';
const admin={role:'admin'};
const manager={role:'manager',team:1};
const fixture=()=>{
 const s=initial(),m=s.matches[0];m.status='live';
 s.players=Array.from({length:16},(_,i)=>({id:'a'+i,name:i===0?'Steve Smith':`Player ${i}`,country:'AUS',role:'Batter'}));
 s.players.push({id:'n',name:'NZ Player',country:'NZ',role:'Batter'});
 m.appearances={a0:'inferred',a11:'substitute',a12:'inferred'};
 m.appearanceOverrides={a13:'played'};
 m.stats={a11:empty(),a14:empty()};m.stats.a11[3]=1;m.stats.a14[3]=2;
 return {s,m};
};
const row=(m,id,status)=>({id,status,before:m.appearanceOverrides?.[id]??'auto',evidence:m.appearances?.[id]??'unknown'});
const save=(s,changes,actor=admin)=>apply(s,actor,{type:'bulkAppearance',match:1,changes});
test('official XI paste matches aliases and excludes non-XI without erasing substitute, fielding or replacement evidence',()=>{
 const {s,m}=fixture(),names=s.players.slice(0,11).map(p=>p.name);names[0]='Steven Smith';
 const choices=appearanceXIChoices(s,m,'AUS',names);
 const c=Object.fromEntries(choices.map(r=>[r.id,r.status]));
 assert.equal(choices.length,16);assert.equal(choices.filter(r=>r.status==='played').length,12);
 assert.equal(c.a0,'played');assert.equal(c.a10,'played');assert.equal(c.a11,'auto');assert.equal(c.a12,'auto');assert.equal(c.a13,'played');assert.equal(c.a14,'auto');assert.equal(c.a15,'not-played');assert.equal(c.n,undefined);
 const before=structuredClone(m.stats);
 save(s,choices.filter(r=>r.status!==(m.appearanceOverrides?.[r.id]??'auto')).map(r=>row(m,r.id,r.status)));
 assert.deepEqual(m.stats,before);assert.equal(appearanceStatus(m,'a10'),'played');assert.equal(appearanceStatus(m,'a11'),'substitute');assert.equal(appearanceStatus(m,'a14'),'unknown');assert.equal(appearanceStatus(m,'a15'),'not-played');
 assert.equal(visible(s,manager).matches[0].appearances.a10,'played');
});
test('XI paste rejects short, duplicated, unmatched and wrong-country names without mutating state',()=>{
 const {s,m}=fixture(),before=structuredClone(s),names=s.players.slice(0,11).map(p=>p.name);
 assert.throws(()=>appearanceXIChoices(s,m,'AUS',names.slice(0,10)),/exactly 11/);
 assert.throws(()=>appearanceXIChoices(s,m,'AUS',[...names.slice(0,10),'Steven Smith']),/Duplicate/);
 assert.throws(()=>appearanceXIChoices(s,m,'AUS',[...names.slice(0,10),'NZ Player']),/Cannot uniquely match/);
 assert.deepEqual(s,before);
});
test('bulk appearance saves both countries atomically and changes no statistics, overrides, scores, lineups or ownership',()=>{
 const {s,m}=fixture(),before=structuredClone(m);m.review={stats:{a0:empty()}};before.review=structuredClone(m.review);
 save(s,[row(m,'a0','played'),row(m,'n','not-played'),row(m,'a11','substitute')]);
 assert.deepEqual(m,{...before,appearanceOverrides:{...before.appearanceOverrides,a0:'played',n:'not-played',a11:'substitute'}});
 assert.match(s.activity[0].message,/updated 3 player appearances/);
 save(s,[row(m,'a0','auto')]);assert.equal(appearanceStatus(m,'a0'),'inferred');
});
test('invalid, duplicate or stale rows reject the whole batch',()=>{
 const {s,m}=fixture(),before=structuredClone(m.appearanceOverrides);
 for(const invalid of [{...row(m,'n','fake')},{...row(m,'a0','not-played')},{...row(m,'missing','played')},{...row(m,'n','played'),before:'played'},{...row(m,'n','played'),evidence:'inferred'}]) {
  assert.throws(()=>save(s,[row(m,'a0','played'),invalid]));assert.deepEqual(m.appearanceOverrides,before);
 }
});
test('only authorised scorers can bulk confirm and finalised Tests stay locked',()=>{
 const {s,m}=fixture();assert.throws(()=>save(s,[row(m,'a0','played')],manager),/Administrator only/);
 s.commissioners={1:['scoring']};save(s,[row(m,'a0','played')],manager);assert.equal(appearanceStatus(m,'a0'),'played');
 m.status='final';assert.throws(()=>save(s,[row(m,'a0','auto')]),/Final result locked/);
});
test('bulk review interface includes country groups, XI paste, inferred shortcut, atomic save and unsaved edit protection',()=>{
 const a=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(a,/bulkAppearanceView\(x\)/);assert.match(a,/data-appearance-xi/);assert.match(a,/data-appearance-inferred/);assert.match(a,/type:"bulkAppearance",match:Number\(f.dataset.match\),changes/);assert.match(a,/bulkAppearanceDirty\(\).*confirm\("Discard unsaved appearance changes/);
});
