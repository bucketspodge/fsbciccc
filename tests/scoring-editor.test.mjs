import test from 'node:test';
import assert from 'node:assert/strict';
import { initial } from '../src/engine.mjs';
import { scoringWeightsView } from '../public/scoring-editor.js';

test('scoring weights are read-only by default with an explicit edit button', () => {
  const s = initial();
  const html = scoringWeightsView(s);
  assert.match(html, /id="edit-weights"/);
  assert.doesNotMatch(html, /<input|<form|type="submit"/);
  assert.equal((html.match(/<tbody>[\s\S]*?<\/tbody>/)[0].match(/<tr>/g) || []).length, 7);
});
test('editing exposes seven constrained inputs and explicit save and cancel controls without changing state', () => {
  const s = initial(), before = structuredClone(s);
  const html = scoringWeightsView(s, true);
  assert.equal((html.match(/<input /g) || []).length, 7);
  assert.equal((html.match(/required min="0" max="1000" step="1"/g) || []).length, 7);
  assert.match(html, /data-form="weights"/);
  assert.match(html, /type="submit">Save scoring weights/);
  assert.match(html, /type="button" id="cancel-weights"/);
  assert.doesNotMatch(scoringWeightsView(s, false), /<input|<form/);
  assert.deepEqual(s, before);
});
test('an open or finalised Test never exposes an edit control or form', () => {
  for (const status of ['open', 'final']) {
    const s = initial(); s.matches[0].status = status;
    for (const editing of [false, true]) {
      const html = scoringWeightsView(s, editing);
      assert.doesNotMatch(html, /id="edit-weights"|<input|<form/);
      assert.match(html, /Scoring is locked/);
    }
  }
});
