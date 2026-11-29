'use strict';

/** GET /cron/run: off without CRON_SECRET, needs the secret, runs the jobs once. Needs PostgreSQL. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../src/db/pool');
const { createApp } = require('../src/app');

let server;
let base;
let dbUp = true;

test.before(async () => {
  try { await pool.query('SELECT 1'); } catch { dbUp = false; }
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  delete process.env.CRON_SECRET;
  server.close();
  await pool.end();
});

test('without CRON_SECRET the route does not exist', async () => {
  delete process.env.CRON_SECRET;
  const r = await fetch(`${base}/cron/run`, { headers: { authorization: 'Bearer anything' } });
  assert.equal(r.status, 404);
});

test('a missing or wrong secret is refused', async () => {
  process.env.CRON_SECRET = 'cron-secret-for-tests-123456';
  assert.equal((await fetch(`${base}/cron/run`)).status, 401);
  assert.equal((await fetch(`${base}/cron/run`, { headers: { authorization: 'Bearer nope' } })).status, 401);
});

test('the right secret runs the request, referral and notification jobs once', async (t) => {
  if (!dbUp) return t.skip('PostgreSQL not reachable');
  process.env.CRON_SECRET = 'cron-secret-for-tests-123456';
  const r = await fetch(`${base}/cron/run?daily=1`, { headers: { authorization: 'Bearer cron-secret-for-tests-123456' } });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.ok, true);
  for (const name of ['expireRequests', 'expireReferralHolds', 'remindPendingReferrals', 'sendPatientReferralSms']) {
    assert.ok(name in body.jobs, name);
  }
  assert.ok(body.notifications && typeof body.notifications === 'object');
  assert.equal(body.stock, 'ran');
});
