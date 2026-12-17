import { fixtures, ladderSnapshot, score, teamScore, locked, appearanceStatus, currentFantasyTeam, fantasySelection } from './engine.mjs';

// Public API is an explicit projection, never the authenticated state or a backup.
// Only committed statistics from opened/finalised rounds are published.
export function spectatorView(s, now = Date.now()) {
  const published = m => (m.status === 'live' || m.status === 'final') && locked(m, now);
  const teams = s.teams.map(({id, name, color}) => ({id, name, color}));
  const playersById = new Map(s.players.map(p => [p.id, p]));
  // Use the saved selection for this Test, not current squad ownership.
  // Do not expose selections for pending Tests, even after their deadline.
  const selected = (m, teamId) => !published(m) ? null : (m.lineups[teamId] || []).map(id => {
    const p = playersById.get(id);
    const values = Object.hasOwn(m.stats, id) ? m.stats[id] : null;
    return {name:p?.name || 'Unknown player', country:p?.country || '', role:p?.role || '',
      points:values ? score(values,s.weights) : null};
  });
  const matches = s.matches.map(m => ({
    id: m.id, name: m.name, start: m.start, end: m.end, status: m.status,
    lastScorePublishedAt: published(m) ? (m.lastScorePublishedAt || null) : null,
    fixtures: fixtures(s, m.id).map(([a,b], i) => ({
      label: m.id === 4 ? (i === 0 ? 'Grand final' : 'Third-place playoff') : '',
      home: a, away: b, homePoints: published(m) ? teamScore(s,m,a) : null,
      awayPoints: published(m) ? teamScore(s,m,b) : null,
      homeSelected: selected(m,a), awaySelected: selected(m,b),
    })),
  }));
  const ladderData = ladderSnapshot(s);
  const standings = ladderData.official;
  const players = s.players.map(({id,name,country,role}) => {
    const rounds = s.matches.map(m => {
      const values = published(m) && Object.hasOwn(m.stats,id) ? m.stats[id] : null;
      const appearance = published(m) ? appearanceStatus(m,id) : "unknown";
      const selection = fantasySelection(s,m,id,now);
      return values ? {match:m.id, points:score(values,s.weights), runs:values[0]+values[7], wickets:values[1]+values[2]+values[8]+values[9], appearance, selection} : {match:m.id,points:null,runs:null,wickets:null,appearance,selection};
    });
    const recorded = rounds.filter(r=>r.points!==null);
    return {name,country,role,fantasyTeam:currentFantasyTeam(s,id),rounds,confirmedTests:rounds.filter(r=>r.appearance==="played").length,inferredTests:rounds.filter(r=>r.appearance==="inferred").length,points:recorded.length ? recorded.reduce((n,r)=>n+r.points,0):null,
      runs:recorded.length ? recorded.reduce((n,r)=>n+r.runs,0):null,
      wickets:recorded.length ? recorded.reduce((n,r)=>n+r.wickets,0):null};
  });
  return {title:s.title,teams,matches,standings,players,liveStandings:ladderData.live,liveRounds:ladderData.liveRounds,hasOfficial:ladderData.hasOfficial,lastScorePublishedAt:ladderData.lastScorePublishedAt};
}
