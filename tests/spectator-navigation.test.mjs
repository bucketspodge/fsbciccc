import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,empty} from '../src/engine.mjs';
import {spectatorView} from '../src/spectator.mjs';

// Exercise the actual client rendering and hash navigation with a minimal DOM stub.
// Not a substitute for visual/browser testing.
test('public match and team routes render selections, preserve privacy and escape names',async()=>{
  const s=initial();s.teams[0].name='Team <unsafe>';
  s.players=[{id:'a',name:'Selected <script>',country:'AUS',role:'Batter'},{id:'b',name:'Unscored player',country:'NZ',role:'Bowler'},{id:'c',name:'Unselected player',country:'NZ',role:'Batter'},{id:'d',name:'Private future player',country:'NZ',role:'Batter'}];
  const m=s.matches[0];m.status='live';m.lineups={1:['a','b'],2:['c']};m.stats={a:empty(),c:empty()};m.stats.a[0]=42;
  s.matches[1].lineups={1:['d']};s.owner={a:2,b:1,c:2};
  const nodes=new Map(),listeners={},toggles={};
  const node=()=>({innerHTML:'',textContent:'',disabled:false,addEventListener(){},setAttribute(){},classList:{toggle(){}}});
  globalThis.document={addEventListener(key,fn){listeners[key]=fn;},getElementById(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);},querySelectorAll(selector){return selector==='[data-ladder-mode]'?['live','official'].map(mode=>({dataset:{ladderMode:mode},addEventListener(event,fn){toggles[mode]=fn;}})):[];}};
  globalThis.location={hash:'#matches'};
  globalThis.window={addEventListener(key,fn){listeners[key]=fn;}};
  globalThis.fetch=async()=>({ok:true,json:async()=>spectatorView(s)});
  const realInterval=globalThis.setInterval;globalThis.setInterval=()=>0;
  try{
    await import('../public/spectator.js');await new Promise(resolve=>setImmediate(resolve));
    const html=()=>nodes.get('results').innerHTML;
    assert.match(html(),/href="#match-1-1"/);assert.match(html(),/href="#team-1"/);assert.match(html(),/class="fixture-board"/);for(const t of s.teams)assert.ok(html().includes('--team-color:'+t.color));
    const go=hash=>{location.hash=hash;listeners.hashchange();};
    go('#match-1-1');assert.match(html(),/Selected &lt;script&gt;/);assert.match(html(),/Unscored player/);assert.match(html(),/42/);assert.match(html(),/Unselected player/);assert.doesNotMatch(html(),/<script>/);assert.match(html(),/Team &lt;unsafe&gt; leads by 42 points/);
    m.stats.a[0]=55;listeners.visibilitychange();await new Promise(resolve=>setImmediate(resolve));assert.match(html(),/leads by 55 points/);
    go('#team-1');assert.match(html(),/public-team-card" style="--team-color:#4177cf/);assert.match(html(),/Team &lt;unsafe&gt;/);assert.match(html(),/Selected &lt;script&gt;/);assert.doesNotMatch(html(),/Unselected player|Private future player/);assert.match(html(),/private until this Test is opened/);
    go('#match-2-1');assert.doesNotMatch(html(),/Private future player/);assert.match(html(),/private until this Test is opened/);
    go('#ladder');assert.match(html(),/href="#team-1"/);assert.match(html(),/public-team-dot/);for(const t of s.teams)assert.ok(html().includes('--team-color:'+t.color));
    assert.match(html(),/data-ladder-mode="live" aria-pressed="true"/);
    toggles.official();assert.match(html(),/data-ladder-mode="official" aria-pressed="true"/);
    toggles.live();assert.match(html(),/data-ladder-mode="live" aria-pressed="true"/);
    go('#players');assert.match(html(),/current ownership/);const leaderboard=nodes.get('player-table').innerHTML;assert.match(leaderboard,/Current fantasy team/);assert.match(leaderboard,/Free agent/);assert.match(leaderboard,/Team &lt;unsafe&gt;/);assert.match(leaderboard,/--team-color:#dc812c/);
    go('#match-4-1');assert.match(html(),/Matchup not available/);
  }finally{globalThis.setInterval=realInterval;delete globalThis.document;delete globalThis.window;delete globalThis.location;}
});
