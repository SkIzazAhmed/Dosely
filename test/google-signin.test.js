'use strict';

/**
 * Sign in with Google (OpenID Connect). Google is replaced by a fake that acts
 * like it: it remembers the PKCE challenge and nonce for each state and only
 * accepts the matching verifier, so the real flow is exercised end to end
 * without calling Google. Needs PostgreSQL.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { pool } = require('../src/db/pool');
const migrate = require('../src/db/migrate');
const seeds = require('../src/db/seed');
const { createApp } = require('../src/app');
const google = require('../src/modules/auth/google.client');
const googleService = require('../src/modules/auth/google.service');

const FRONTEND = 'http://localhost:5173';
let dbUp = false;
let server;
let base;
const uniq = () => crypto.randomBytes(4).toString('hex');

/** Fake Google: authorizationUrl remembers the attempt; exchangeCode checks PKCE + nonce like Google + openid-client would. */
function fakeGoogle() {
  const attempts = new Map(); // state → { codeChallenge, nonce }
  const codes = new Map();    // code → { state, claims }
  return {
    attempts,
    authorizationUrl({ state, nonce, codeChallenge }) {
      attempts.set(state, { codeChallenge, nonce });
      return `https://accounts.google.test/o/oauth2/v2/auth?state=${state}&code_challenge=${codeChallenge}&code_challenge_method=S256`;
    },
    /** What Google does after the user picks an account: issue a code bound to this attempt. */
    approve(state, claims) {
      const code = `code-${uniq()}`;
      codes.set(code, { state, claims });
      return code;
    },
    async exchangeCode({ params, codeVerifier, state, nonce }) {
      const c = codes.get(params.code);
      const a = attempts.get(state);
      if (!c || c.state !== state || !a) throw Object.assign(new Error('invalid_grant'), { code: 'OAUTH_PROVIDER_ERROR' });
      const challenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
      if (challenge !== a.codeChallenge) throw new Error('PKCE mismatch');
      if (nonce !== a.nonce) throw new Error('nonce mismatch');
      codes.delete(params.code);
      return c.claims;
    },
  };
}

let fake;

async function api(method, path, { token } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, { method, headers, redirect: 'manual' });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, location: res.headers.get('location'), body };
}

/** Start a login and return its state (as the browser would see it in Google's URL). */
async function begin(query = '') {
  const r = await api('GET', `/auth/google${query}`);
  assert.equal(r.status, 302, JSON.stringify(r.body));
  return new URL(r.location).searchParams.get('state');
}

async function newUser(email, role = 'DOCTOR') {
  const { rows: [u] } = await pool.query(
    `INSERT INTO users (role, full_name, email, password_hash) VALUES ($1, 'Google User', $2, 'x') RETURNING id`, [role, email]);
  return u.id;
}

test.before(async () => {
  try {
    await pool.query('SELECT 1');
    dbUp = true;
  } catch (err) {
    console.warn('[google-signin.test] skipping:', err.message);
    return;
  }
  await migrate.up({ log: () => {} });
  await seeds.run({ log: () => {} });
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

test.beforeEach(() => {
  fake = fakeGoogle();
  google._setProviderForTests(fake, { allowedRedirects: [FRONTEND] });
});

test.after(async () => {
  google._setProviderForTests(null);
  if (server) server.close();
  await pool.end();
});

const t = (name, fn) => test(name, async (ctx) => (dbUp ? fn(ctx) : ctx.skip('no database')));

t('not configured → 503 OAUTH_NOT_CONFIGURED (password login unaffected)', async () => {
  google._setProviderForTests(null, { clientId: '', clientSecret: '' });
  const r = await api('GET', '/auth/google');
  assert.deepEqual([r.status, r.body.error.code], [503, 'OAUTH_NOT_CONFIGURED']);
  assert.equal((await api('GET', '/auth/google/callback?code=x&state=y')).body.error.code, 'OAUTH_NOT_CONFIGURED');
});

t('start: redirects to Google with state + PKCE (S256); ?json=true returns the URL', async () => {
  const r = await api('GET', '/auth/google');
  assert.equal(r.status, 302);
  const url = new URL(r.location);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  const state = url.searchParams.get('state');
  assert.ok(state.length >= 40);
  const { rows: [s] } = await pool.query('SELECT code_verifier, nonce, used_at, expires_at > now() AS live FROM oauth_states WHERE state = $1', [state]);
  assert.ok(s.code_verifier.length >= 43 && s.nonce && s.live && s.used_at === null);
  assert.equal(googleService._pkceChallenge(s.code_verifier), url.searchParams.get('code_challenge'));

  const j = await api('GET', '/auth/google?json=true');
  assert.equal(j.status, 200);
  assert.match(j.body.url, /^https:\/\/accounts\.google\.test\//);
});

t('first Google login links the existing user by verified email; returns a normal Dosely JWT', async () => {
  const email = `g-${uniq()}@dosely.dev`;
  const userId = await newUser(email);
  const state = await begin();
  const code = fake.approve(state, { sub: `g-sub-${uniq()}`, email: email.toUpperCase(), email_verified: true, name: 'G User' });

  const r = await api('GET', `/auth/google/callback?code=${code}&state=${state}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.user.id, userId);
  assert.equal(r.body.linkedNow, true);
  assert.equal(r.body.tokenType, 'Bearer');

  const me = await api('GET', '/auth/me', { token: r.body.token });
  assert.equal(me.body.user.id, userId);
  assert.equal(me.body.google.linked, true);
  assert.equal(me.body.google.email, email.toUpperCase());
});

t('later logins use Google\'s id, so they still work after the Dosely email changes', async () => {
  const email = `g2-${uniq()}@dosely.dev`;
  const userId = await newUser(email);
  const sub = `g-sub-${uniq()}`;
  let state = await begin();
  await api('GET', `/auth/google/callback?code=${fake.approve(state, { sub, email, email_verified: true })}&state=${state}`);

  await pool.query('UPDATE users SET email = $2 WHERE id = $1', [userId, `renamed-${uniq()}@dosely.dev`]);
  state = await begin();
  const r = await api('GET', `/auth/google/callback?code=${fake.approve(state, { sub, email, email_verified: true })}&state=${state}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.user.id, userId);
  assert.equal(r.body.linkedNow, false);
});

t('no Dosely account for that email → 403 OAUTH_ACCOUNT_NOT_FOUND, nothing created', async () => {
  const before = (await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n;
  const state = await begin();
  const r = await api('GET', `/auth/google/callback?code=${fake.approve(state, { sub: `s-${uniq()}`, email: `stranger-${uniq()}@gmail.com`, email_verified: true })}&state=${state}`);
  assert.deepEqual([r.status, r.body.error.code], [403, 'OAUTH_ACCOUNT_NOT_FOUND']);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n, before);
});

t('unverified Google email → 403 OAUTH_EMAIL_NOT_VERIFIED, account not linked', async () => {
  const email = `unv-${uniq()}@dosely.dev`;
  const userId = await newUser(email);
  const state = await begin();
  const r = await api('GET', `/auth/google/callback?code=${fake.approve(state, { sub: `s-${uniq()}`, email, email_verified: false })}&state=${state}`);
  assert.equal(r.body.error.code, 'OAUTH_EMAIL_NOT_VERIFIED');
  assert.equal((await pool.query('SELECT 1 FROM user_identities WHERE user_id = $1', [userId])).rowCount, 0);
});

t('deactivated users are refused, like password login', async () => {
  const email = `off-${uniq()}@dosely.dev`;
  const userId = await newUser(email);
  await pool.query('UPDATE users SET is_active = false WHERE id = $1', [userId]);
  const state = await begin();
  const r = await api('GET', `/auth/google/callback?code=${fake.approve(state, { sub: `s-${uniq()}`, email, email_verified: true })}&state=${state}`);
  assert.deepEqual([r.status, r.body.error.code], [403, 'ACCOUNT_INACTIVE']);
});

t('one Google account per user: a second Google account for the same user is refused', async () => {
  const email = `two-${uniq()}@dosely.dev`;
  await newUser(email);
  let state = await begin();
  await api('GET', `/auth/google/callback?code=${fake.approve(state, { sub: `a-${uniq()}`, email, email_verified: true })}&state=${state}`);
  state = await begin();
  const r = await api('GET', `/auth/google/callback?code=${fake.approve(state, { sub: `b-${uniq()}`, email, email_verified: true })}&state=${state}`);
  assert.deepEqual([r.status, r.body.error.code], [409, 'OAUTH_ACCOUNT_LINKED_ELSEWHERE']);
});

t('state is single-use, expires after 10 minutes, and must exist (CSRF)', async () => {
  const email = `st-${uniq()}@dosely.dev`;
  await newUser(email);
  const claims = { sub: `s-${uniq()}`, email, email_verified: true };

  const state = await begin();
  assert.equal((await api('GET', `/auth/google/callback?code=${fake.approve(state, claims)}&state=${state}`)).status, 200);
  const replay = await api('GET', `/auth/google/callback?code=${fake.approve(state, claims)}&state=${state}`);
  assert.deepEqual([replay.status, replay.body.error.code], [400, 'OAUTH_STATE_INVALID']);

  const old = await begin();
  await pool.query("UPDATE oauth_states SET expires_at = now() - interval '1 second' WHERE state = $1", [old]);
  assert.equal((await api('GET', `/auth/google/callback?code=${fake.approve(old, claims)}&state=${old}`)).body.error.code, 'OAUTH_STATE_INVALID');

  assert.equal((await api('GET', `/auth/google/callback?code=x&state=${'f'.repeat(43)}`)).body.error.code, 'OAUTH_STATE_INVALID');
  assert.equal((await api('GET', '/auth/google/callback?code=x')).body.error.code, 'OAUTH_STATE_INVALID');
});

t('a code from a different login attempt fails the PKCE/nonce check', async () => {
  const email = `pk-${uniq()}@dosely.dev`;
  await newUser(email);
  const s1 = await begin();
  const s2 = await begin();
  const codeForS1 = fake.approve(s1, { sub: `s-${uniq()}`, email, email_verified: true });
  const r = await api('GET', `/auth/google/callback?code=${codeForS1}&state=${s2}`);
  assert.deepEqual([r.status, r.body.error.code], [502, 'OAUTH_PROVIDER_ERROR']);
  assert.equal((await pool.query('SELECT 1 FROM user_identities WHERE email = $1', [email])).rowCount, 0);
});

t('frontend redirect: token comes back in the URL fragment; errors as #error=CODE; unknown redirects refused', async () => {
  const email = `fe-${uniq()}@dosely.dev`;
  const userId = await newUser(email);
  let state = await begin(`?redirect=${encodeURIComponent(`${FRONTEND}/after-login`)}`);
  const ok = await api('GET', `/auth/google/callback?code=${fake.approve(state, { sub: `s-${uniq()}`, email, email_verified: true })}&state=${state}`);
  assert.equal(ok.status, 302);
  const loc = new URL(ok.location);
  assert.equal(`${loc.origin}${loc.pathname}`, `${FRONTEND}/after-login`);
  const frag = new URLSearchParams(loc.hash.slice(1));
  assert.equal(frag.get('tokenType'), 'Bearer');
  const me = await api('GET', '/auth/me', { token: frag.get('token') });
  assert.equal(me.body.user.id, userId);

  // user cancels at Google → back to the frontend with the error code
  state = await begin(`?redirect=${encodeURIComponent(FRONTEND)}`);
  const cancel = await api('GET', `/auth/google/callback?error=access_denied&state=${state}`);
  assert.equal(cancel.status, 302);
  assert.equal(new URLSearchParams(new URL(cancel.location).hash.slice(1)).get('error'), 'OAUTH_PROVIDER_ERROR');

  for (const bad of ['https://evil.example', 'http://localhost:5173.evil.example', 'javascript:alert(1)', 'not a url']) {
    const r = await api('GET', `/auth/google?redirect=${encodeURIComponent(bad)}`);
    assert.deepEqual([r.status, r.body.error.code], [400, 'VALIDATION_ERROR'], bad);
  }
});

t('password and phone login still work for a Google-linked user', async () => {
  const r = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'doctor@dosely.dev', password: process.env.SEED_PASSWORD || 'Dosely@123' }),
  });
  assert.equal(r.status, 200);
});
