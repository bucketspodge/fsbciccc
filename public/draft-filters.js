// Presentation-only filtering: the server remains authoritative for every pick.
import { roles, countries, ownersFromPicks, lastTestStatus } from './engine.js?v=0.2.15';
export const defaultDraftFilters = () => ({ search: '', country: '', role: '', eligibility: '', owner: 'all', sort: 'name', lastTest: '', shortlist: '' });
const fold = v => String(v ?? '').normalize('NFKD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").toLowerCase().trim();
export function draftPlayerRows(state, filters = defaultDraftFilters()) {
  const owners = state.owner ?? ownersFromPicks(state);
  const picks = new Map(state.draft.picks.map((p, i) => [p.player, i + 1]));
  const query = fold(filters.search);
  const rows = state.players.map(player => ({ player, owner: owners[player.id] ?? null, pick: picks.get(player.id) ?? null }));
  const available = rows.filter(r => r.owner === null).length;
  const matched = rows.filter(({player: p, owner}) => {
    const shortlist = state.myShortlist || [];
    if (filters.shortlist === 'yes' && !shortlist.includes(p.id)) return false;
    if (filters.lastTest && lastTestStatus(state,p) !== filters.lastTest) return false;
    const t = state.teams.find(t => t.id === owner);
    return (!query || fold(`${p.name} ${p.country} ${countries[p.country] ?? ''} ${p.role} ${t?.name ?? ''}`).includes(query)) &&
      (!filters.country || p.country === filters.country) &&
      (!filters.role || p.role === filters.role) &&
      (!filters.eligibility || (roles[p.role] ?? []).includes(filters.eligibility)) &&
      (filters.owner === 'all' || (filters.owner === 'available' ? owner === null : filters.owner === 'owned' ? owner !== null : owner === Number(filters.owner)));
  });
  const byName = (a,b) => a.player.name.localeCompare(b.player.name) || String(a.player.id).localeCompare(String(b.player.id));
  const statSort = (a,b,field,direction) => {
    const x=a.player.career?.[field], y=b.player.career?.[field];
    return Number(x == null)-Number(y == null) || (x == null || y == null ? 0 : direction*(x-y));
  };
  matched.sort((a,b) => Number(a.owner !== null) - Number(b.owner !== null) || (filters.sort === 'batAvg' ? statSort(a,b,'batAvg',-1) : filters.sort === 'bowlAvg' ? statSort(a,b,'bowlAvg',1) : filters.sort === 'tests' ? statSort(a,b,'tests',-1) : filters.sort === 'priority' ? ((state.myShortlist || []).indexOf(a.player.id) + 1 || Infinity) - ((state.myShortlist || []).indexOf(b.player.id) + 1 || Infinity) : filters.sort === 'country' ? a.player.country.localeCompare(b.player.country) : filters.sort === 'role' ? a.player.role.localeCompare(b.player.role) : filters.sort === 'pick' ? (a.pick ?? Infinity) - (b.pick ?? Infinity) : 0) || byName(a,b));
  return { rows: matched, total: rows.length, available };
}
