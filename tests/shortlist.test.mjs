import test from 'node:test';
import assert from 'node:assert/strict';
import {initial, apply, visible, lastTestStatus, validateLastTestXI, validateBackup} from '../src/engine.mjs';
import {draftPlayerRows, defaultDraftFilters} from '../public/draft-filters.js';
const admin={role:'admin'}, m1={role:'manager',team:1},m2={role:'manager',team:2};
const state=()=>{const s=initial(); s.players=[{id:'a',name:'Matthew Renshaw',country:'AUS',role:'Batter'},{id:'b',name:'Steve Smith',country:'AUS',role:'Batter'},{id:'c',name:'Tom Latham',country:'NZ',role:'Batter'}];return s;};
const now=Date.parse('2026-12-05T00:00:00Z');
const xi={country:'AUS',date:'2026-10-27',match:'South Africa, Cape Town',source:'https://www.cricket.com.au/matches/CA%3A39992',xi:['Matt Renshaw',...Array.from({length:10},(_,i)=>`Player ${i}`)]};
const add=(s,a,id)=>apply(s,a,{type:'shortlist',player:id,selected:true},now);
test('shortlist is manager-specific, persistent and not visible to admin or activity feed',()=>{
 const s=state(); add(s,m1,'a');add(s,m1,'a');add(s,m2,'b');
 assert.deepEqual(visible(s,m1).myShortlist,['a']);assert.deepEqual(visible(s,m2).myShortlist,['b']);assert.deepEqual(visible(s,admin).myShortlist,[]);assert.ok(!('shortlists' in visible(s,m2)));assert.equal(s.activity.length,0);assert.equal(s.draft.picks.length,0);
 assert.throws(()=>add(s,admin,'a'),/Manager account/);assert.throws(()=>add(s,m1,'not-real'),/Unknown player/);
});
test('shortlist reorder, removal, existing draft availability and deleted player cleanup',()=>{
 const s=state();add(s,m1,'a');add(s,m1,'b');apply(s,m1,{type:'shortlist',player:'b',move:-1},now);assert.deepEqual(s.shortlists[1],['b','a']);
 s.draft.picks=[{player:'b',team:2}];let v=visible(s,m1);assert.deepEqual(draftPlayerRows(v,{...defaultDraftFilters(),shortlist:'yes',sort:'priority'}).rows.map(r=>r.player.id),['a','b']);
 apply(s,m1,{type:'shortlist',player:'b',selected:false},now);assert.deepEqual(s.shortlists[1],['a']);
 s.draft.picks=[];apply(s,admin,{type:'removePlayer',player:'a'},now);assert.deepEqual(s.shortlists[1],[]);
 s.draft.status='complete';assert.throws(()=>add(s,m1,'c'),/complete/);
});
test('latest XI is explicit, dated, country-specific and recognizes Matt/Matthew Renshaw',()=>{
 const s=state();assert.equal(lastTestStatus(s,s.players[0]),'unknown');
 assert.throws(()=>apply(s,m1,{type:'lastTestXI',records:[xi]},now),/Administrator only/);
 apply(s,admin,{type:'lastTestXI',records:[xi]},now);assert.equal(lastTestStatus(s,s.players[0]),'played');assert.equal(lastTestStatus(s,s.players[1]),'not-played');assert.equal(lastTestStatus(s,s.players[2]),'unknown');
 assert.deepEqual(draftPlayerRows(visible(s,m1),{...defaultDraftFilters(),lastTest:'played'}).rows.map(r=>r.player.id),['a']);
 assert.equal(s.players.length,3);assert.deepEqual(s.draft.picks,[]);assert.deepEqual(s.matches[0].stats,{});
 const p={id:'late',name:'Player 1',country:'AUS',role:'Bowler'};s.players.push(p);assert.equal(lastTestStatus(s,p),'played');
 assert.throws(()=>apply(s,admin,{type:'lastTestXI',records:[{...xi,date:'2026-10-20'}]},now),/newer/);
 apply(s,admin,{type:'lastTestXI',records:[{...xi,date:'2026-11-15',xi:['Steve Smith',...xi.xi.slice(1)]}]},now);assert.equal(lastTestStatus(s,s.players[0]),'not-played');assert.equal(lastTestStatus(s,s.players[1]),'played');
});
test('XI validation rejects incomplete lists, duplicates, invalid sources and future dates; backups validate optional data',()=>{
 for(const bad of [{...xi,xi:xi.xi.slice(1)},{...xi,xi:[xi.xi[0],...xi.xi.slice(0,10)]},{...xi,source:'javascript:alert(1)'},{...xi,date:'2027-01-01'}])assert.throws(()=>validateLastTestXI([bad],now));
 assert.throws(()=>validateLastTestXI([xi,xi],now));
 const s=state();apply(s,admin,{type:'lastTestXI',records:[xi]},now);add(s,m1,'a');assert.doesNotThrow(()=>validateBackup({format:'fsbciccc-backup-v1',state:s}));s.shortlists[1].push('bad');assert.throws(()=>validateBackup({format:'fsbciccc-backup-v1',state:s}),/shortlist/);
});
