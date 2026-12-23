import assert from 'node:assert/strict';
import test from 'node:test';
import { config } from './settings.js';
import { addPast, historyKey, readHistory, writeHistory } from './walk-history.js';

function memory() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
}

test('history snapshots keep model settings without other inputs and restore both kinds of goal', () => {
  const storage = memory();
  const empty = readHistory(storage);
  assert.deepEqual(empty, { past: [], goal: null });
  const current = config({ stiffKnee: 55 }, 'left', true);
  current.observations = ['private'];
  const history = addPast(empty, current);
  current.detail.stiffKnee = 0;
  assert.equal(empty.past.length, 0);
  assert.equal(history.past[0].config.detail.stiffKnee, 55);
  for (const goal of [null, { type: 'walk', id: 48 }, { type: 'model', config: config({ vaulting: 75 }) }]) {
    const next = { ...history, goal };
    writeHistory(storage, next);
    assert.deepEqual(readHistory(storage), next);
    assert.doesNotMatch(storage.getItem(historyKey), /observations|feelings|private/);
  }
});

test('new entries come first, the oldest expires at 20, and the goal survives', () => {
  let history = { past: [], goal: { type: 'walk', id: 1 } };
  for (let i = 0; i <= 20; i++) history = addPast(history, config({ stiffKnee: i * 5 }));
  const storage = memory();
  writeHistory(storage, history);
  const { past, goal } = readHistory(storage);
  assert.equal(past.length, 20);
  assert.equal(new Set(past.map((row) => row.id)).size, 20);
  assert.deepEqual(past.map((row) => row.config.detail.stiffKnee), Array.from({ length: 20 }, (_, i) => 100 - i * 5));
  assert.deepEqual(goal, { type: 'walk', id: 1 });
});

test('reject malformed entries, incomplete settings and invalid targets without overwriting good history', () => {
  const storage = memory();
  const valid = addPast(readHistory(storage), config());
  writeHistory(storage, valid);
  const row = valid.past[0];
  const incomplete = config();
  delete incomplete.detail.vaulting;
  const invalid = config();
  invalid.detail.toeOff = 45;
  for (const bad of [
    null,
    {},
    { ...valid, past: [row, row] },
    { ...valid, past: [{ ...row, date: 'yesterday' }] },
    { ...valid, past: [{ ...row, config: invalid }] },
    { ...valid, goal: { type: 'model', config: incomplete } },
    ...[0, 49, 1.5, '4'].map((id) => ({ ...valid, goal: { type: 'walk', id } })),
  ]) {
    assert.throws(() => writeHistory(storage, bad));
    const corrupt = memory();
    corrupt.setItem(historyKey, JSON.stringify(bad));
    assert.throws(() => readHistory(corrupt));
  }
  assert.deepEqual(readHistory(storage), valid);
  storage.setItem(historyKey, '{');
  assert.throws(() => readHistory(storage), SyntaxError);
});

test('storage errors reach the UI', () => {
  const fail = () => { throw Error('storage unavailable'); };
  assert.throws(() => readHistory({ getItem: fail }), /storage unavailable/);
  assert.throws(() => writeHistory({ setItem: fail }, { past: [], goal: null }), /storage unavailable/);
});
