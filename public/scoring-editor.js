// Read-only by default; this UI does not replace the server's authorization and lock checks.
import { labels } from './engine.js?v=0.2.15';
export function scoringWeightsView(state, editing = false) {
  const unlocked = state.matches.every(m => m.status === 'pending');
  const open = unlocked && editing;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const rows = labels.map((label, i) => `<tr><td>${esc(label)}</td><td>${open ? `<input aria-label="${esc(label)} points" name="weight${i}" value="${esc(state.weights[i])}" type="number" required min="0" max="1000" step="1" inputmode="numeric">` : esc(state.weights[i])}</td></tr>`).join('');
  const table = `<div class="tablewrap"><table><thead><tr><th>Action</th><th>Points</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  const title = `<div class="row between scoring-weights-heading"><h2>Scoring weights</h2>${unlocked && !open ? '<button type="button" id="edit-weights" class="secondary">Edit scoring weights</button>' : ''}</div>`;
  if (!unlocked) return title + table + '<p class="muted">Scoring is locked because a Test has opened. Historical results are not affected.</p>';
  if (!open) return title + table + '<p class="muted">Read-only. Select Edit scoring weights to change the rules for this series.</p>';
  return title + '<p class="muted">Editing scoring weights. Applies to both innings, all players and all Tests. Existing scores are recalculated; weights lock when the first Test opens. Historical archives are unchanged.</p>' + `<form data-form="weights">${table}<div class="row section"><button type="submit">Save scoring weights</button><button type="button" id="cancel-weights" class="secondary">Cancel</button></div></form>`;
}
