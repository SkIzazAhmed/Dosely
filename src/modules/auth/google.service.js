'use strict';

/**
 * "Sign in with Google" for existing Dosely users.
 *
 *   start({ redirectTo }) → { url }           Google login URL (state + PKCE + nonce stored, 10 min)
 *   finish(query)         → { user, token, linkedNow, redirectTo }
 *
 * Rules:
 *   - Google only proves identity. The Dosely account must already exist (an
 *     ADMIN creates it, with its role / doctor profile / shop staff role).
 *   - First Google login links the account whose email matches Google's
 *     VERIFIED email (case-insensitive). Later logins use Google's stable user id
 *     ("sub"), so they keep working even if either email changes.
 *   - One Google account per user and one user per Google account.
 *   - Deactivated users are refused, as with password login.
 *   - Each login attempt (state) is single-use and expires after 10 minutes.
 * After that it's the normal Dosely JWT — nothing else in the app changes.
 */

const crypto = require('node:crypto');
const { query } = require('../../db/pool');
const { withTransaction } = require('../../db/transaction');
const { AppError } = require('../../shared/errors');
const { signToken } = require('../../shared/jwt');
const users = require('../users/users.service');
const google = require('./google.client');

const PROVIDER = 'GOOGLE';

const b64url = (buf) => buf.toString('base64url');
const randomToken = (bytes = 32) => b64url(crypto.randomBytes(bytes));
const pkceChallenge = (verifier) => b64url(crypto.createHash('sha256').update(verifier).digest());

/** Is this ?redirect= target one of the configured frontend pages? */
function isAllowedRedirect(target) {
  let u;
  try {
    u = new URL(target);
  } catch {
    return false;
  }
  if (!['http:', 'https:'].includes(u.protocol)) return false;
  if (u.origin === google.ownOrigin()) return true; // this server's own pages, e.g. the home page at /
  return google.allowedRedirects().some((allowed) => {
    try {
      const a = new URL(allowed);
      if (a.pathname === '/' && !allowed.endsWith('/')) return u.origin === a.origin; // bare origin
      return u.origin === a.origin && u.pathname.startsWith(a.pathname);
    } catch {
      return false;
    }
  });
}

function assertConfigured() {
  if (!google.isConfigured()) throw new AppError('OAUTH_NOT_CONFIGURED');
}

async function start({ redirectTo } = {}) {
  assertConfigured();
  if (redirectTo && !isAllowedRedirect(redirectTo)) {
    throw AppError.validation([{ field: 'redirect', issue: 'not an allowed redirect (see OAUTH_ALLOWED_REDIRECTS)' }]);
  }
  const state = randomToken();
  const nonce = randomToken();
  const codeVerifier = randomToken(48);

  await query("DELETE FROM oauth_states WHERE expires_at < now() - interval '1 day'");
  await query(
    `INSERT INTO oauth_states (state, provider, code_verifier, nonce, redirect_to) VALUES ($1, $2, $3, $4, $5)`,
    [state, PROVIDER, codeVerifier, nonce, redirectTo || null]
  );
  const url = await google.authorizationUrl({ state, nonce, codeChallenge: pkceChallenge(codeVerifier) });
  return { url };
}

/** Consume the state in one statement, so it can't be replayed even if the rest fails. */
async function consumeState(state) {
  if (typeof state !== 'string' || state.length < 20 || state.length > 200) return null;
  const { rows } = await query(
    `UPDATE oauth_states SET used_at = now()
      WHERE state = $1 AND provider = $2 AND used_at IS NULL AND expires_at > now()
      RETURNING code_verifier, nonce, redirect_to`,
    [state, PROVIDER]
  );
  return rows[0] || null;
}

/** Find the Dosely user for these Google claims, linking on first login. */
async function resolveUser(claims) {
  return withTransaction(async (client) => {
    const { rows: [linked] } = await client.query(
      'SELECT id, user_id FROM user_identities WHERE provider = $1 AND subject = $2 FOR UPDATE',
      [PROVIDER, claims.sub]
    );
    let userId;
    let linkedNow = false;
    if (linked) {
      userId = linked.user_id;
      await client.query('UPDATE user_identities SET last_login_at = now() WHERE id = $1', [linked.id]);
    } else {
      if (!claims.email) throw new AppError('OAUTH_ACCOUNT_NOT_FOUND');
      const { rows: [u] } = await client.query(
        'SELECT id FROM users WHERE lower(email) = lower($1) FOR UPDATE', [claims.email]);
      if (!u) throw new AppError('OAUTH_ACCOUNT_NOT_FOUND', undefined, { email: claims.email });
      const { rowCount } = await client.query(
        'SELECT 1 FROM user_identities WHERE user_id = $1 AND provider = $2', [u.id, PROVIDER]);
      if (rowCount) throw new AppError('OAUTH_ACCOUNT_LINKED_ELSEWHERE');
      await client.query(
        `INSERT INTO user_identities (user_id, provider, subject, email, last_login_at) VALUES ($1, $2, $3, $4, now())`,
        [u.id, PROVIDER, claims.sub, claims.email]
      );
      userId = u.id;
      linkedNow = true;
    }
    return { userId, linkedNow };
  });
}

/**
 * Finish the login from Google's redirect (?code=&state= or ?error=&state=).
 * Errors carry `redirectTo` when the attempt was valid, so the route can send
 * the browser back to the frontend with #error=CODE.
 */
async function finish(params) {
  assertConfigured();
  const attempt = await consumeState(params.state);
  if (!attempt) throw new AppError('OAUTH_STATE_INVALID');
  const redirectTo = attempt.redirect_to || null;

  try {
    if (params.error) throw new AppError('OAUTH_PROVIDER_ERROR', undefined, { reason: String(params.error).slice(0, 100) });
    if (!params.code) throw new AppError('OAUTH_PROVIDER_ERROR', undefined, { reason: 'missing code' });

    const claims = await google.exchangeCode({ params, codeVerifier: attempt.code_verifier, state: params.state, nonce: attempt.nonce });
    if (!claims || !claims.sub) throw new AppError('OAUTH_PROVIDER_ERROR', undefined, { reason: 'no subject in ID token' });
    if (claims.email_verified !== true) throw new AppError('OAUTH_EMAIL_NOT_VERIFIED');

    const { userId, linkedNow } = await resolveUser(claims);
    const user = await users.getById(userId);
    if (!user || !user.isActive) throw new AppError('ACCOUNT_INACTIVE');
    await users.recordLogin(userId);
    return { user: await users.getById(userId), token: signToken(user), linkedNow, redirectTo };
  } catch (err) {
    err.redirectTo = redirectTo;
    throw err;
  }
}

/** For GET /auth/me: is Google linked, and with which email. */
async function linkedIdentity(userId) {
  const { rows } = await query(
    'SELECT email, created_at, last_login_at FROM user_identities WHERE user_id = $1 AND provider = $2', [userId, PROVIDER]);
  return rows[0] ? { linked: true, email: rows[0].email, linkedAt: rows[0].created_at, lastLoginAt: rows[0].last_login_at } : { linked: false };
}

module.exports = { start, finish, linkedIdentity, isAllowedRedirect, _pkceChallenge: pkceChallenge };
