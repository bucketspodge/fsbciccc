import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, apply, order } from '../src/engine.mjs';
const admin = { role: 'admin' };
const settings = (s, ids, mode = 'snake') => ({ type: 'settings', title: s.title, squadSize: s.squadSize, mode, order: ids, names: s.teams.map(t => t.name) });
function permutations(xs) {
  return xs.length ? xs.flatMap((x, i) => permutations(xs.filter((_, j) => i !== j)).map(rest => [x, ...rest])) : [[]];
}
test('all 24 manager orders preserve identities and produce correct snake and standard sequences', () => {
  for (const ids of permutations([1, 2, 3, 4])) {
    for (const mode of ['snake', 'standard']) {
      const s = initial();
      const teams = structuredClone(s.teams);
      apply(s, admin, settings(s, ids, mode));
      assert.deepEqual(s.teams, teams);
      assert.deepEqual(order(s).slice(0, 8), [...ids, ...(mode === 'snake' ? [...ids].reverse() : ids)]);
      for (let i = 0; i < 24; i += 4) assert.equal(new Set(order(s).slice(i, i + 4)).size, 4);
    }
  }
});
test('server rejects duplicate, missing and unknown team IDs, manager edits and post-start edits', () => {
  const s = initial();
  for (const ids of [[1,1,3,4],[1,2,3],[1,2,3,5],[1,2,3,4,4],['1',2,3,4]]) {
    assert.throws(() => apply(s, admin, settings(s, ids)), /Invalid draft order/);
    assert.deepEqual(s.draft.order, [1,2,3,4]);
  }
  assert.throws(() => apply(s, { role:'manager', team:1 }, settings(s, [4,3,2,1])));
  for (const status of ['live','paused','complete']) {
    s.draft.status = status;
    assert.throws(() => apply(s, admin, settings(s, [4,3,2,1])), /Settings locked/);
    assert.deepEqual(s.draft.order, [1,2,3,4]);
  }
});
