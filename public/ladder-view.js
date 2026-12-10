// Shared rendering for authenticated and public ladders. Team names/links
// are supplied by their existing escaped renderers; all other text is escaped.
const escape = v => String(v ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const ladderMode = (choice, liveRounds) => choice || (liveRounds.length ? 'live' : 'official');
export function renderLadder(snapshot, choice, teamName, table) {
  const mode = ladderMode(choice,snapshot.liveRounds), live = mode === 'live';
  const rows = live ? snapshot.live : snapshot.official;
  const compare = live && snapshot.hasOfficial && snapshot.liveRounds.length > 0;
  const status = live && snapshot.liveRounds.length ? `Provisional · ${snapshot.liveRounds.map(m=>m.name).join(' / ')}` : live ? 'No regular-season Test in progress' : 'Finalised regular rounds only';
  const movement = n => n > 0 ? `<span class="ladder-up" aria-label="Up ${n} places">↑${n}</span>` : n < 0 ? `<span class="ladder-down" aria-label="Down ${-n} places">↓${-n}</span>` : '<span class="muted">—</span>';
  const timestamp = snapshot.lastScorePublishedAt;
  const time = timestamp && Number.isFinite(Date.parse(timestamp)) ? new Date(timestamp).toLocaleString('en-AU',{timeZone:'Australia/Melbourne',dateStyle:'medium',timeStyle:'short'}) + ' (Melbourne)' : 'Not recorded yet';
  return `<div class="card ladder-card"><div class="row between ladder-toolbar"><div role="group" aria-label="Ladder view" class="ladder-switch"><button type="button" data-ladder-mode="live" aria-pressed="${live}" class="${live?'':'secondary'}">Live ladder</button><button type="button" data-ladder-mode="official" aria-pressed="${!live}" class="${live?'secondary':''}">Official ladder</button></div><span class="chip ${live&&snapshot.liveRounds.length?'live-status':''}">${escape(status)}</span></div>${table(['Rank',...(compare?['vs official']:[]),'Team','P','W','L','D','For','Against','%','Pts'],rows.map(t=>[t.rank,...(compare?[movement(t.movement)]:[]),teamName(t.id),t.played??t.w+t.l+t.d,t.w,t.l,t.d,t.for,t.against,t.infinitePercentage?'∞':t.percentage==null?'—':t.percentage.toFixed(1),`<strong>${t.points}</strong>`]))}<p class="muted ladder-note">${live?'Includes provisional results from opened regular-season fixtures with recorded selected-player scores. Unpublished API reviews and finals are excluded. Finals qualification uses the official ladder only.':'Only finalised regular rounds count. Finals qualification uses these standings.'}${compare?' Arrows compare live rank with official rank.':''} Two points per win, one per draw. Percentage breaks ties; equal percentage uses team ID provisionally.</p><small>Last recorded scoring update: ${escape(time)}</small></div>`;
}
