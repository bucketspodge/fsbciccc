import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,apply,empty,reviewPlan,score,visible} from '../src/engine.mjs';
const admin={role:'admin'};
function setup(){
 const s=initial();s.players=[{id:'p1',name:'Steve Smith',country:'AUS',role:'Batter',apiId:''},{id:'p2',name:"Will O'Rourke",country:'NZ',role:'Bowler',apiId:''}];
 const m=s.matches[0];m.status='live';
 const old=empty();old[0]=28;old[3]=1;old[5]=1;
 apply(s,admin,{type:'stats',match:1,player:'p1',values:old});
 const stats=empty();stats[0]=32;stats[3]=2;stats[7]=9;
 m.review={at:'2026-12-10T00:00:00Z',stats:{p1:stats},flagged:{},warnings:[],blocking:[],appearances:{p1:'inferred'},runouts:{}};
 return {s,m};
}
function publish(s,m,choices=[],extra={},actor=admin){return apply(s,actor,{type:'publishReview',match:1,reviewAt:m.review.at,useApiFields:choices,...extra});}
const runs={id:'p1',field:0,manual:28,api:32};
test('default keeps manual fields, publishes other API fields, includes runout',()=>{
 const {s,m}=setup();const projected=reviewPlan(s,m).p1.next;
 publish(s,m);assert.deepEqual(m.stats.p1,projected);assert.equal(score(m.stats.p1,s.weights),52);assert.deepEqual(m.overrides.p1,[0,3]);
});
test('select API for one field: exact preview, release only that field, later pulls update automatically',()=>{
 const {s,m}=setup();const r=structuredClone(m.review);const plan=reviewPlan(s,m,m.review,new Map([['p1',new Set([0])]]));
 publish(s,m,[runs]);assert.deepEqual(m.stats.p1,plan.p1.next);assert.equal(score(m.stats.p1,s.weights),56);assert.deepEqual(m.overrides.p1,[3]);assert.match(m.lastUpdate.message,/1 manual field returned to API/);
 r.stats.p1[0]=45;r.stats.p1[3]=3;m.review=r;publish(s,m);assert.equal(m.stats.p1[0],45);assert.equal(m.stats.p1[3],1);assert.equal(m.stats.p1[5],1);
});
test('matching API value can also release manual protection',()=>{
 const {s,m}=setup();m.review.stats.p1[0]=28;publish(s,m,[{...runs,api:28}]);assert.deepEqual(m.overrides.p1,[3]);
});
test('lower choice held preserves override, explicit lower acceptance releases it',()=>{
 const {s,m}=setup();m.review.stats.p1[0]=24;const r=structuredClone(m.review);const choice={...runs,api:24};
 publish(s,m,[choice]);assert.equal(m.stats.p1[0],28);assert.deepEqual(m.overrides.p1,[0,3]);assert.ok(m.unresolved.p1);
 m.review=r;publish(s,m,[choice],{acceptLower:true});assert.equal(m.stats.p1[0],24);assert.deepEqual(m.overrides.p1,[3]);
});
test('reject stale review, changed manual value, duplicate and run-out choices without changing scores or locks',()=>{
 for (const [choices,extra,pattern] of [ [[runs],{reviewAt:'stale'},/review changed/], [[{...runs,manual:29}],{},/figures changed/], [[{...runs,api:30}],{},/figures changed/], [[runs,runs],{},/Duplicate/], [[{...runs,field:5,manual:1,api:0}],{},/Invalid API field/], [[{...runs,field:7,manual:0,api:9}],{},/figures changed/] ]){
  const {s,m}=setup();const before=structuredClone(m);assert.throws(()=>publish(s,m,choices,extra),pattern);assert.deepEqual(m,before);
 }
});
test('withheld records cannot release fields and unprivileged managers cannot submit choices',()=>{
 const {s,m}=setup();assert.throws(()=>publish(s,m,[runs],{},{role:'manager',team:1}),/Administrator only/);assert.equal(visible(s,{role:'manager',team:1}).matches[0].review,undefined);
 m.review.flagged.p1=['Wicket mismatch'];m.review.warnings=['Wicket mismatch'];assert.throws(()=>publish(s,m,[runs],{accept:true}),/withheld/);assert.deepEqual(m.overrides.p1,[0,3]);
});
test('scoring commissioner can release all protected fields and no override remains',()=>{
 const {s,m}=setup();s.commissioners={4:['scoring']};publish(s,m,[runs,{id:'p1',field:3,manual:1,api:2}],{},{role:'manager',team:4});assert.equal(m.overrides.p1,undefined);assert.equal(m.stats.p1[3],2);assert.equal(m.stats.p1[5],1);
});
