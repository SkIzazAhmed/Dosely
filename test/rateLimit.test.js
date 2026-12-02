'use strict';

/** Rate limiting: counts in PostgreSQL, 429 with Retry-After, fail open, off switch. Needs PostgreSQL. */

process.env.RATE_LIMIT = 'on';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const { pool } = require('../src/db/pool');
const { createApp } = require('../src/app');
const { rateLimit, byLoginAccount, byCaller } = require('../src/middleware/rateLimit');
const { errorHandler } = require('../src/middleware/errorHandler');

let dbUp = true;
let server;
let base;
const listen = (app) => new Promise((ok) => { const s = app.listen(0, () => ok(s)); });

test.before(async () => {
  try { await pool.query('SELECT 1 FROM rate_limit_hits LIMIT 1'); } catch { dbUp = false; }
  server = await listen(createApp());
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  delete process.env.RATE_LIMIT;
  server.close();
  await pool.end();
});

const login = (body) => fetch(`${base}/auth/login`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});

/** A tiny app with one limited route, for testing the limiter on its own. */
async function miniApp(opts) {
  const app = express();
  app.get('/x', rateLimit({ windowSec: 60, key: () => 'k', ...opts }), (req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  const s = await listen(app);
  return { url: `http://127.0.0.1:${s.address().port}/x`, close: () => s.close() };
}

test('the 11th login attempt for one account in 15 minutes gets 429', async (t) => {
  if (!dbUp) return t.skip('PostgreSQL not reachable or not migrated');
  const email = `nobody-${crypto.randomBytes(4).toString('hex')}@example.com`;
  for (let i = 0; i < 10; i++) assert.equal((await login({ email, password: 'wrong-password' })).status, 401);
  const r = await login({ email: email.toUpperCase(), password: 'wrong-password' }); // same account, any case
  assert.equal(r.status, 429);
  assert.ok(Number(r.headers.get('retry-after')) > 0);
  const body = await r.json();
  assert.equal(body.error.code, 'RATE_LIMITED');
  assert.ok(body.error.details.retryAfterSeconds > 0);
});

test('another account from the same place is not blocked by the first', async (t) => {
  if (!dbUp) return t.skip('PostgreSQL not reachable or not migrated');
  const r = await login({ email: `other-${crypto.randomBytes(4).toString('hex')}@example.com`, password: 'wrong-password' });
  assert.equal(r.status, 401);
});

test('a limiter allows exactly `limit` requests and reports what is left', async (t) => {
  if (!dbUp) return t.skip('PostgreSQL not reachable or not migrated');
  const app = await miniApp({ name: `t-${crypto.randomBytes(4).toString('hex')}`, limit: 3 });
  try {
    const seen = [];
    for (let i = 0; i < 4; i++) {
      const r = await fetch(app.url);
      seen.push([r.status, r.headers.get('ratelimit-remaining')]);
    }
    assert.deepEqual(seen, [[200, '2'], [200, '1'], [200, '0'], [429, '0']]);
  } finally { app.close(); }
});

test('if counting fails the request still goes through', async () => {
  const original = pool.query;
  pool.query = async () => { throw new Error('database down'); };
  const app = await miniApp({ name: 'fail-open', limit: 1 });
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal((await fetch(app.url)).status, 200);
    assert.equal((await fetch(app.url)).status, 200);
  } finally {
    pool.query = original;
    console.warn = warn;
    app.close();
  }
});

test('RATE_LIMIT=off turns every limit off', async () => {
  process.env.RATE_LIMIT = 'off';
  const app = await miniApp({ name: 'off', limit: 0 });
  try {
    assert.equal((await fetch(app.url)).status, 200);
  } finally {
    process.env.RATE_LIMIT = 'on';
    app.close();
  }
});

test('API calls are counted; /health and the cron route are not', async (t) => {
  if (!dbUp) return t.skip('PostgreSQL not reachable or not migrated');
  assert.equal((await fetch(`${base}/auth/me`)).headers.get('ratelimit-limit'), '600');
  assert.equal((await fetch(`${base}/health`)).headers.get('ratelimit-limit'), null);
  assert.equal((await fetch(`${base}/cron/run`)).headers.get('ratelimit-limit'), null);
});

test('callers are told apart: token holders by token, others by IP; accounts by email or phone', () => {
  const req = (headers, body, ip = '1.2.3.4') => ({ get: (h) => headers[h.toLowerCase()], body, ip });
  assert.equal(byCaller(req({ authorization: 'Bearer abc' })), 'token:Bearer abc');
  assert.equal(byCaller(req({})), 'ip:1.2.3.4');
  assert.equal(byLoginAccount(req({}, { email: ' A@B.com ' })), 'email:a@b.com');
  assert.equal(byLoginAccount(req({}, { phone: '+91 98450 12345' })), 'phone:9845012345');
  assert.equal(byLoginAccount(req({}, {})), null);
});
