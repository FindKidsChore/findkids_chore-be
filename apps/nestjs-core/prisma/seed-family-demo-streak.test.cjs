'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { projectPet, parseArgs } = require('./seed-family-demo-streak.cjs');
const event = (day, hour = 8) => ({
  id: `${day}:${hour}`,
  day,
  at: `${day}T${String(hour).padStart(2, '0')}:00:00Z`,
});
test('deduplicates days and keeps the actual latest completion, not seed time', () => {
  const events = [
    event('2026-12-01'),
    event('2026-12-01', 20),
    event('2026-12-02'),
    event('2026-12-03'),
  ];
  const p = projectPet('kid', null, events.reverse());
  assert.deepEqual(p.days, ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.equal(p.bestStreak, 3);
  assert.equal(p.lastActivityAt, '2026-12-03T08:00:00.000Z');
  assert.equal(p.lostAt, null);
});
test('backfill preserves real days, newer activity, name, restores and higher records', () => {
  const before = {
    kidId: 'kid',
    name: 'Original fixture name',
    bestStreak: 50,
    lastActivityAt: '2026-12-08T10:00:00.000Z',
    lostAt: null,
    restoreMonth: '2026-12',
    restoresUsed: 2,
    days: ['2026-12-08'],
  };
  const snapshot = JSON.stringify(before);
  const p = projectPet('kid', before, [
    event('2026-12-06'),
    event('2026-12-07'),
  ]);
  assert.equal(JSON.stringify(before), snapshot);
  assert.equal(p.name, before.name);
  assert.equal(p.bestStreak, 50);
  assert.equal(p.lastActivityAt, before.lastActivityAt);
  assert.equal(p.restoresUsed, 2);
  assert.deepEqual(p.days, ['2026-12-06', '2026-12-07', '2026-12-08']);
});
test('replays 72-hour loss and preserves an existing lost state', () => {
  const p = projectPet('kid', null, [
    event('2026-12-01'),
    event('2026-12-02'),
    event('2026-12-03'),
    event('2026-12-06'),
  ]);
  assert.equal(p.lostAt, '2026-12-06T08:00:00.000Z');
  assert.equal(projectPet('kid', p, [event('2026-12-07')]).lostAt, p.lostAt);
});
test('a missing day breaks the current run without losing the historical record', () => {
  const p = projectPet('kid', null, [
    event('2026-12-01'),
    event('2026-12-02'),
    event('2026-12-03'),
    event('2026-12-05'),
    event('2026-12-06'),
  ]);
  assert.equal(p.bestStreak, 3);
  assert.equal(p.lostAt, null);
});
test('CLI defaults to read-only and requires backup/fingerprint to write', () => {
  const args = [
    '--email',
    'parent@example.test',
    '--family-id',
    'family',
    '--base-backup',
    'base.json',
  ];
  assert.equal(parseArgs(args).apply, false);
  assert.throws(() => parseArgs([...args, '--apply']), /backup-file/);
  assert.throws(
    () =>
      parseArgs([...args, '--verify', '--apply', '--backup-file', 'new.json']),
    /read-only/,
  );
});
