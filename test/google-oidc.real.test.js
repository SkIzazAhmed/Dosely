'use strict';

/**
 * The real openid-client path, against a local stand-in for Google: an HTTP
 * server with a token endpoint and a JWKS, issuing RS256-signed ID tokens.
 * This checks what the fake-provider tests can't: that openid-client verifies
 * the ID token's signature, issuer, audience, expiry and nonce, and sends the
 * PKCE verifier. Needs PostgreSQL. (accounts.google.com itself isn't contacted.)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { pool } = require('../src/db/pool');
const migrate = require('../src/db/migrate');
const { createApp } = require('../src/app');
const google = require('../src/modules/auth/google.client');

const CLIENT_ID = 'dosely-test.apps.googleusercontent.com';
const CLIENT_SECRET = 'test-secret';
let dbUp = false;
let app;
let base;
let idp;
let issuerUrl;
const uniq = () => crypto.randomBytes(4).toString('hex');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const otherKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
const KID = 'test-key-1';

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

function signJwt(payload, key = privateKey) {
  const head = b64url({ alg: 'RS256', typ: 'JWT', kid: KID });
  const body = b64url(payload);
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), key).toString('base64url');
  return `${head}.${body}.${sig}`;
}

// What the stand-in issues for the next code: tests set these before each login
let nextClaims;
let tamper = {};
let lastTokenRequest;

function startIdp() {
  return new Promise((resolve) => {
    idp = http.createServer((req, res) => {
      if (req.url === '/jwks') {
        const jwk = publicKey.export({ format: 'jwk' });
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify({ keys: [{ ...jwk, kid: KID, use: 'sig', alg: 'RS256' }] }));
      }
      if (req.url === '/token' && req.method === 'POST') {
        let raw = '';
        req.on('data', (c) => { raw += c; });
        req.on('end', () => {
          const form = new URLSearchParams(raw);
          lastTokenRequest = { form, auth: req.headers.authorization };
          const now = Math.floor(Date.now() / 1000);
          const claims = {
            iss: tamper.iss || issuerUrl,
            aud: tamper.aud || CLIENT_ID,
            iat: now,
            exp: tamper.expired ? now - 60 : now + 3600,
            nonce: tamper.nonce || nextClaims.nonce,
            ...nextClaims.claims,
          };
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({
            access_token: 'at', token_type: 'Bearer', expires_in: 3600,
            id_token: signJwt(claims, tamper.wrongKey ? otherKey : privateKey),
          }));
        });
        return;
      }
      res.statusCode = 404;
      res.end();
    }).listen(0, () => {
      issuerUrl = `http://127.0.0.1:${idp.address().port}`;
      resolve();
    });
  });
}

async function get(path) {
  const res = await fetch(`${base}${path}`, { redirect: 'manual' });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, location: res.headers.get('location'), body };
}

/** Start a login through the real client; returns { state, nonce, challenge } as Google would receive them. */
async function begin() {
  const r = await get('/auth/google');
  assert.equal(r.status, 302);
  const u = new URL(r.location);
  return { url: u, state: u.searchParams.get('state'), nonce: u.searchParams.get('nonce'), challenge: u.searchParams.get('code_challenge') };
}

test.before(async () => {
  try {
    await pool.query('SELECT 1');
    dbUp = true;
  } catch (err) {
    console.warn('[google-oidc.real.test] skipping:', err.message);
    return;
  }
  await migrate.up({ log: () => {} });
  await startIdp();
  app = createApp().listen(0);
  base = `http://127.0.0.1:${app.address().port}`;
  google._useIssuerForTests({
    issuer: issuerUrl,
    authorization_endpoint: `${issuerUrl}/auth`,
    token_endpoint: `${issuerUrl}/token`,
    jwks_uri: `${issuerUrl}/jwks`,
    id_token_signing_alg_values_supported: ['RS256'],
  }, { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, redirectUri: `${base}/auth/google/callback` });
});

test.beforeEach(() => {
  tamper = {};
});

test.after(async () => {
  google._setProviderForTests(null);
  if (app) app.close();
  if (idp) idp.close();
  await pool.end();
});

const t = (name, fn) => test(name, async (ctx) => (dbUp ? fn(ctx) : ctx.skip('no database')));

async function userWithEmail() {
  const email = `real-${uniq()}@dosely.dev`;
  const { rows: [u] } = await pool.query(
    `INSERT INTO users (role, full_name, email, password_hash) VALUES ('DOCTOR', 'Real OIDC', $1, 'x') RETURNING id`, [email]);
  return { id: u.id, email };
}

t('authorization URL: client id, redirect URI, code flow, openid email profile, PKCE S256, nonce', async () => {
  const { url, state, nonce, challenge } = await begin();
  assert.equal(`${url.origin}${url.pathname}`, `${issuerUrl}/auth`);
  assert.equal(url.searchParams.get('client_id'), CLIENT_ID);
  assert.equal(url.searchParams.get('redirect_uri'), `${base}/auth/google/callback`);
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('scope'), 'openid email profile');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(state && nonce && challenge);
});

t('valid signed ID token → logged in; the token request carried the PKCE verifier and client credentials', async () => {
  const u = await userWithEmail();
  const { state, nonce, challenge } = await begin();
  nextClaims = { nonce, claims: { sub: `real-${uniq()}`, email: u.email, email_verified: true } };
  const r = await get(`/auth/google/callback?code=abc&state=${state}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.user.id, u.id);

  const verifier = lastTokenRequest.form.get('code_verifier');
  assert.equal(crypto.createHash('sha256').update(verifier).digest('base64url'), challenge);
  assert.equal(lastTokenRequest.form.get('grant_type'), 'authorization_code');
  assert.equal(lastTokenRequest.form.get('code'), 'abc');
  assert.ok(lastTokenRequest.auth && lastTokenRequest.auth.startsWith('Basic '));
});

for (const [name, change] of [
  ['signed with the wrong key', { wrongKey: true }],
  ['wrong audience (another app\'s token)', { aud: 'someone-else.apps.googleusercontent.com' }],
  ['wrong issuer', { iss: 'https://evil.example' }],
  ['expired', { expired: true }],
  ['wrong nonce (replayed token)', { nonce: 'not-the-nonce' }],
]) {
  t(`ID token ${name} → 502 OAUTH_PROVIDER_ERROR, nobody logged in or linked`, async () => {
    const u = await userWithEmail();
    const { state, nonce } = await begin();
    nextClaims = { nonce, claims: { sub: `bad-${uniq()}`, email: u.email, email_verified: true } };
    tamper = change;
    const r = await get(`/auth/google/callback?code=abc&state=${state}`);
    assert.deepEqual([r.status, r.body.error.code], [502, 'OAUTH_PROVIDER_ERROR']);
    assert.equal((await pool.query('SELECT 1 FROM user_identities WHERE user_id = $1', [u.id])).rowCount, 0);
  });
}
