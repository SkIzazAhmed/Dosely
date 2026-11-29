'use strict';

/** Home and status: / sends browsers to the web app, /status is the status page, API clients get JSON. Needs PostgreSQL for the db field. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../src/db/pool');
const { createApp } = require('../src/app');
const google = require('../src/modules/auth/google.client');
const googleService = require('../src/modules/auth/google.service');
const { version } = require('../package.json');

let server;
let base;

test.before(() => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  google._setProviderForTests(null);
  server.close();
  await pool.end();
});

test('browsers opening / go to the web app', async () => {
  const r = await fetch(`${base}/`, { headers: { accept: 'text/html' }, redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/app/');
});

test('/status gives browsers the HTML page with the login form and Google button', async () => {
  const r = await fetch(`${base}/status`, { headers: { accept: 'text/html' } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  const html = await r.text();
  assert.match(html, /<title>Dosely<\/title>/);
  assert.match(html, /id="form"/);
  assert.match(html, /Sign in with Google/);
});

test('API clients get status JSON: name, version, db, googleSignIn', async () => {
  google._setProviderForTests(null, { clientId: '', clientSecret: '' });
  const r = await fetch(`${base}/`, { headers: { accept: 'application/json' } });
  const body = await r.json();
  const again = await (await fetch(`${base}/status`, { headers: { accept: 'application/json' } })).json();
  assert.deepEqual(again, body);
  assert.equal(body.name, 'Dosely');
  assert.equal(body.version, version);
  assert.ok(['up', 'down'].includes(body.db));
  assert.equal(body.googleSignIn, false);
});

test("Google sign-in may return to this server's own pages; other sites still refused", () => {
  google._setProviderForTests({ authorizationUrl() {}, exchangeCode() {} }, { redirectUri: 'http://localhost:3000/auth/google/callback', allowedRedirects: [] });
  assert.equal(googleService.isAllowedRedirect('http://localhost:3000/'), true);
  assert.equal(googleService.isAllowedRedirect('http://localhost:3001/'), false);
  assert.equal(googleService.isAllowedRedirect('https://evil.example/'), false);
});
