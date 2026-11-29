'use strict';

/** Job locks are transaction-scoped: a busy job is skipped, and nothing stays locked after a run. Needs PostgreSQL. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../src/db/pool');
const { runJob } = require('../src/jobs');

let dbUp = true;
test.before(async () => { try { await pool.query('SELECT 1'); } catch { dbUp = false; } });
test.after(() => pool.end());

test('a second run of the same job is skipped while the first holds the lock, and the lock is gone afterwards', async (t) => {
  if (!dbUp) return t.skip('PostgreSQL not reachable');
  let release;
  const slow = { name: `lock-test-${Date.now()}`, run: () => new Promise((r) => { release = () => r({ done: [1] }); }) };
  const first = runJob(slow, { log: () => {} });
  while (!release) await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(await runJob(slow, { log: () => {} }), { skipped: true });
  release();
  assert.deepEqual(await first, { done: [1] });
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory'");
  assert.equal(rows[0].n, 0, 'no advisory lock left behind');
  assert.deepEqual(await runJob({ name: slow.name, run: async () => ({ again: [1] }) }, { log: () => {} }), { again: [1] });
});

test('a job that throws releases its lock', async (t) => {
  if (!dbUp) return t.skip('PostgreSQL not reachable');
  const name = `lock-throw-${Date.now()}`;
  await assert.rejects(runJob({ name, run: async () => { throw new Error('boom'); } }, { log: () => {} }), /boom/);
  assert.deepEqual(await runJob({ name, run: async () => ({ ok: [1] }) }, { log: () => {} }), { ok: [1] });
});
