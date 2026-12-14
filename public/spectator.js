import { renderLadder, ladderMode } from "./ladder-view.js?v=0.2.27";
let ladderChoice = null;
const $ = id => document.getElementById(id);
const escape = v => String(v ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => v == null ? '—' : escape(v);
const pages = ['matches','ladder','players'];
const route = hash => {
  const value = hash.replace(/^#/, '');
  return pages.includes(value) || /^(?:team-[1-4]|match-[1-4]-[1-4])$/.test(value) ? value : 'matches';
};
let page = route(location.hash);
let data = null, busy = false;
let filters = {search:'',country:'',role:'',round:'all',sort:'points',direction:'desc'};
const team = id => data.teams.find(t=>t.id===id)?.name || 'TBC';
const teamColor = id => { const value=data.teams.find(t=>t.id===id)?.color; return /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#6c8377'; };
const teamStyle = id => `--team-color:${teamColor(id)}`;
const teamLink = (id, dot=true) => `<a class="public-detail-link public-team-link" style="${teamStyle(id)}" href="#team-${escape(id)}">${dot?'<span class="public-team-dot" aria-hidden="true"></span>':''}${escape(team(id))}</a>`;
const tile = (id,points) => `<div class="fixture-team" style="${teamStyle(id)}">${teamLink(id,false)}<strong>${num(points)}</strong></div>`;
const matchLink = (m,f,label='View matchup &amp; selected players') => `<a class="public-detail-link" href="#match-${escape(m.id)}-${escape(f.home)}">${label}</a>`;
const table = (headers, rows) => `<div class="tablewrap"><table><thead><tr>${headers.map(h=>`<th scope="col">${escape(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const opt = (value,label,current) => `<option value="${escape(value)}" ${String(value)===current?'selected':''}>${escape(label)}</option>`;
function matchView(){return `<h2>Fantasy fixtures &amp; results</h2><p class="muted">Live scores reflect the latest committed scoring update, not ball-by-ball cricket scores.</p><div class="fixture-board">${data.matches.map(m=>`<article class="card fixture-round"><h3 class="fixture-round-title">${escape(m.name)}</h3><div class="fixture-round-status"><span class="chip ${m.status==='final'?'good':m.status==='live'?'live-status':''}">${escape({pending:'Upcoming',live:'In progress',final:'Final'}[m.status]||m.status)}</span></div><small class="fixture-round-date">${escape(m.start||'Dates to be confirmed')}${m.end?' – '+escape(m.end):''}</small>${m.fixtures.length?m.fixtures.map((f,i)=>`${f.label?`<h3 class="fixture-label fixture-label-${i}">${escape(f.label)}</h3>`:''}<div class="fixture fixture-match-${i}">${tile(f.home,f.homePoints)}<span>v</span>${tile(f.away,f.awayPoints)}</div><p class="fixture-link fixture-link-${i}">${matchLink(m,f)}</p>`).join(''):'<p class="muted fixture-empty">Finals opponents determined after three rounds.</p>'}</article>`).join('')}</div>`;}
const ladderData = () => ({official:data.standings,live:data.liveStandings||data.standings,liveRounds:data.liveRounds||[],hasOfficial:data.hasOfficial,lastScorePublishedAt:data.lastScorePublishedAt});
function ladderView(){return `<h2>Competition ladder</h2>${renderLadder(ladderData(),ladderChoice,teamLink,table)}`;}
function selectionCard(id, points, selected){
  const body = selected == null ? '<p class="muted">Selected players are private until this Test is opened.</p>' : selected.length ? `<div class="public-selection">${selected.map(p=>`<div class="player"><div><strong>${escape(p.name)}</strong><br><small>${escape(p.country)} · ${escape(p.role)}</small></div><strong>${num(p.points)}</strong></div>`).join('')}</div>` : '<p class="muted">No selected players recorded.</p>';
  return `<article class="card public-team-card" style="${teamStyle(id)}"><div class="row between"><h3>${teamLink(id)}</h3><div><small>Team points</small><div class="kpi">${num(points)}</div></div></div><div class="row between"><small>Selected fantasy players</small><small>Points</small></div>${body}</article>`;
}
const selectionNote = '<p class="muted">Only players selected in the fantasy lineup for this Test are shown. A dash means no committed score has been recorded yet; zero is a recorded zero. Selection does not confirm an official Test appearance.</p>';
function matchDetail(matchId,homeId){
  const m=data.matches.find(m=>m.id===matchId), f=m?.fixtures.find(f=>f.home===homeId);
  if(!f)return '<p>Matchup not available.</p><a class="public-detail-link" href="#matches">Back to matches</a>';
  return `<p><a class="public-detail-link" href="#matches">← All matches</a></p><h2>${escape(m.name)}${f.label?' · '+escape(f.label):''}</h2><p>${teamLink(f.home)} v ${teamLink(f.away)}</p>${selectionNote}<div class="grid wide">${selectionCard(f.home,f.homePoints,f.homeSelected)}${selectionCard(f.away,f.awayPoints,f.awaySelected)}</div>`;
}
function teamDetail(id){
  if(!data.teams.some(t=>t.id===id))return '<p>Team not available.</p><a class="public-detail-link" href="#ladder">Back to ladder</a>';
  const live = ladderMode(ladderChoice,data.liveRounds||[]) === "live" && (data.liveRounds||[]).length > 0;
  const standing=(live ? data.liveStandings : data.standings).find(t=>t.id===id);
  return `<p><a class="public-detail-link" href="#ladder">← Ladder</a> · <a class="public-detail-link" href="#matches">All matches</a></p><h2 class="public-team-heading" style="${teamStyle(id)}"><span class="public-team-dot" aria-hidden="true"></span>${escape(team(id))}</h2>${standing?`<p class="muted">${live?"Live (provisional) ladder":"Official ladder"} position ${standing.rank} · ${standing.points} competition points</p>`:''}${selectionNote}<div class="stack">${data.matches.map(m=>{
    const f=m.fixtures.find(f=>f.home===id||f.away===id);
    if(!f)return `<article class="card"><h3>${escape(m.name)}</h3><p class="muted">Opponent to be confirmed.</p></article>`;
    const home=f.home===id, opponent=home?f.away:f.home;
    return `<section><div class="row between"><h3>${escape(m.name)} · v ${teamLink(opponent)}</h3>${matchLink(m,f,'View matchup')}</div>${selectionCard(id,home?f.homePoints:f.awayPoints,home?f.homeSelected:f.awaySelected)}</section>`;
  }).join('')}</div>`;
}
function playerControls(){return `<h2>Test player leaderboard</h2><p class="muted">All players in the series pool, including undrafted players. Fantasy team shows current ownership; a single-Test view also shows whether and for whom the player was selected in that Test. Points are individual fantasy points, regardless of fantasy lineup selection. A dash means no published score. Confirmed and inferred appearances are separate; substitute fielding points do not count as appearances.</p><div class="card"><div class="formgrid"><label>Search player<input type="search" id="player-search" value="${escape(filters.search)}" placeholder="Player name"></label><label>Country<select id="player-country">${opt('','All countries',filters.country)}${[...new Set(data.players.map(p=>p.country))].sort().map(c=>opt(c,c,filters.country)).join('')}</select></label><label>Speciality<select id="player-role">${opt('','All specialities',filters.role)}${[...new Set(data.players.map(p=>p.role))].sort().map(c=>opt(c,c,filters.role)).join('')}</select></label><label>Test / series<select id="player-round">${opt('all','Entire series',filters.round)}${data.matches.map(m=>opt(m.id,m.name,filters.round)).join('')}</select></label><label>Sort by<select id="player-sort">${[['points','Fantasy points'],['runs','Runs'],['wickets','Wickets'],['confirmedTests','Confirmed Tests'],['name','Player name'],['country','Country'],['role','Speciality']].map(([v,l])=>opt(v,l,filters.sort)).join('')}</select></label><label>Order<select id="player-direction">${opt('desc','Highest / Z–A',filters.direction)}${opt('asc','Lowest / A–Z',filters.direction)}</select></label></div><div id="player-table"></div></div>`;}
function playerTeamCell(p){
  // The series view lists current squads; a Test view also shows its saved selection.
  const owner = p.fantasyTeam;
  const ownership = owner == null ? '<span class="muted">Free agent</span>' : teamLink(owner);
  const selected = p.selection;
  const detail = filters.round==='all' ? '' : selected?.status==='selected' ? `Selected${selected.team!==owner ? ` for ${teamLink(selected.team)}` : ''}` : selected?.status==='not-selected' ? 'Not selected this Test' : 'Selection not released';
  return `<div class="score-team-cell">${ownership}${detail?`<small>${detail}</small>`:''}</div>`;
}
function playerTable(){let rows=data.players.filter(p=>(!filters.country||p.country===filters.country)&&(!filters.role||p.role===filters.role)&&p.name.toLowerCase().includes(filters.search.trim().toLowerCase())).map(p=>({...p,...(filters.round==='all'?{}:p.rounds.find(r=>String(r.match)===filters.round)||{points:null,runs:null,wickets:null,appearance:'unknown'})}));
if(filters.round!=='all') rows=rows.map(p=>({...p,confirmedTests:p.appearance==='played'?1:0,inferredTests:p.appearance==='inferred'?1:0}));
rows.sort((a,b)=>{const x=a[filters.sort],y=b[filters.sort];if(x==null||y==null)return x==null&&y==null?a.name.localeCompare(b.name):x==null?1:-1;const delta=typeof x==='number'?x-y:String(x).localeCompare(String(y));return delta*(filters.direction==='asc'?1:-1)||a.name.localeCompare(b.name);});
$('player-table').innerHTML=`<p class="muted">${rows.length} of ${data.players.length} players</p>${table(['Player','Current fantasy team','Country','Speciality','Runs','Wickets','Confirmed Tests','Inferred Tests',...(filters.round==='all'?data.matches.map(m=>'Test '+m.id):[]),'Fantasy points'],rows.map(p=>[escape(p.name),playerTeamCell(p),escape(p.country),escape(p.role),num(p.runs),num(p.wickets),num(p.confirmedTests),num(p.inferredTests),...(filters.round==='all'?p.rounds.map(r=>num(r.points)):[]),`<strong>${num(p.points)}</strong>`]))}`;}
function render(){if(!data)return; const activePage=page.startsWith('match-')?'matches':page.startsWith('team-')?'ladder':page; $('series-title').textContent=data.title;document.querySelectorAll('[data-page]').forEach(b=>{b.classList.toggle('active',b.dataset.page===activePage);b.setAttribute('aria-pressed',String(b.dataset.page===activePage));});$('results').innerHTML=page==='matches'?matchView():page==='ladder'?ladderView():page.startsWith('match-')?matchDetail(...page.split('-').slice(1).map(Number)):page.startsWith('team-')?teamDetail(Number(page.split('-')[1])):playerControls();if(page==='ladder'){for(const b of document.querySelectorAll('[data-ladder-mode]'))b.addEventListener('click',()=>{ladderChoice=b.dataset.ladderMode;render();document.querySelector?.(`[data-ladder-mode="${ladderChoice}"]`)?.focus();});}if(page==='players'){playerTable();for(const key of Object.keys(filters)){const el=$('player-'+key);el.addEventListener(key==='search'?'input':'change',()=>{filters[key]=el.value; if(key==='sort'){filters.direction=['name','country','role'].includes(el.value)?'asc':'desc';$('player-direction').value=filters.direction;}playerTable();});}}}
async function refresh(){if(busy)return;busy=true;$('refresh').disabled=true;try{const r=await fetch('/api/spectator',{credentials:'omit',cache:'no-store'});if(!r.ok)throw Error('Scores are unavailable');data=await r.json();$('refresh-status').textContent='Last checked '+new Date().toLocaleTimeString();if(page==='players'&&$('player-table')){ $('series-title').textContent=data.title;playerTable(); }else render();}catch{$('refresh-status').textContent=data?'Refresh failed — showing last loaded scores.':'Unable to load scores. Please retry.';}finally{busy=false;$('refresh').disabled=false;}}
document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>{page=b.dataset.page;location.hash=page;render();}));window.addEventListener('hashchange',()=>{page=route(location.hash);render();});$('refresh').addEventListener('click',refresh);refresh();setInterval(()=>{if(!document.hidden)refresh();},60000);
