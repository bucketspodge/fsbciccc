import { appearanceStatus, freeAgents, playerSeriesPoints, previousTestPoints, score } from './engine.js?v=0.2.29';
const published = m => ['live','final'].includes(m.status);
const ranked = (rows,key) => rows.sort((a,b)=>(b[key] ?? -1)-(a[key] ?? -1)||a.player.name.localeCompare(b.player.name));
// Only committed records from an opened Test. No review or private lineup data.
export function publishedPlayerRows(s,m) {
  if (!published(m)) return [];
  return ranked(s.players.filter(p=>Object.hasOwn(m.stats,p.id)||appearanceStatus(m,p.id)!=='unknown').map(player=>({
    player, points:Object.hasOwn(m.stats,player.id)?score(m.stats[player.id],s.weights):null,
    series:playerSeriesPoints(s,player.id), appearance:appearanceStatus(m,player.id)
  })), 'points');
}
// Both owned trade candidates and free agents use the same published individual totals.
export function tradePlayerRows(s, players, next) {
  return players.map(player=>({player,series:playerSeriesPoints(s,player.id),
    last:previousTestPoints(s,next?.id ?? Infinity,player.id)}));
}
// The current free-agent pool includes players released in a previous swap.
export function freeAgentRows(s,next) {
  return ranked(tradePlayerRows(s,freeAgents(s),next), 'series');
}
