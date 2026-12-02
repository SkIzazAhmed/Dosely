'use strict';

/**
 * Rate limiting: at most `limit` requests per caller in each `windowSec` window.
 *
 * Counts live in PostgreSQL (table rate_limit_hits), not in memory, because on
 * Vercel several copies of the app run at once and each starts fresh. One
 * upsert per request counts the hit and returns the new total.
 *
 * Over the limit → 429 RATE_LIMITED with a Retry-After header. If the database
 * can't be reached the request goes through (fail open): a limiter outage
 * should not take the whole API down with it.
 *
 * Off when RATE_LIMIT=off, and under `node --test` unless RATE_LIMIT=on, so
 * the other tests can log in as often as they like.
 */

const crypto = require('node:crypto');
const { pool } = require('../db/pool');
const { AppError } = require('../shared/errors');

const PRUNE_EVERY = 200; // about one request in 200 also deletes windows older than a day

function enabled() {
  const v = (process.env.RATE_LIMIT || '').toLowerCase();
  if (v === 'off') return false;
  if (v === 'on') return true;
  return !process.env.NODE_TEST_CONTEXT;
}

const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');

/** Count one hit for (bucket, key) in the current window; returns the new total. */
async function hit(bucket, key, windowStartSec) {
  const { rows: [r] } = await pool.query(
    `INSERT INTO rate_limit_hits (bucket, key_hash, window_start)
     VALUES ($1, $2, to_timestamp($3))
     ON CONFLICT (bucket, key_hash, window_start)
     DO UPDATE SET hits = rate_limit_hits.hits + 1
     RETURNING hits`,
    [bucket, hash(key), windowStartSec]
  );
  return r.hits;
}

function prune() {
  pool.query(`DELETE FROM rate_limit_hits WHERE window_start < now() - interval '1 day'`).catch(() => {});
}

/**
 * @param {object} o
 * @param {string} o.name        bucket name, e.g. 'login-account'
 * @param {number} o.limit       requests allowed per window
 * @param {number} o.windowSec   window length in seconds
 * @param {(req) => string|null} o.key  who is calling; null skips the limit for this request
 * @param {(req) => boolean} [o.skip]
 */
function rateLimit({ name, limit, windowSec, key, skip }) {
  return async function rateLimiter(req, res, next) {
    if (!enabled() || (skip && skip(req))) return next();
    const k = key(req);
    if (!k) return next();

    const nowSec = Date.now() / 1000;
    const windowStart = Math.floor(nowSec / windowSec) * windowSec;
    const resetIn = Math.max(1, Math.ceil(windowStart + windowSec - nowSec));

    let hits;
    try {
      hits = await hit(name, k, windowStart);
    } catch (err) {
      console.warn(`[rate-limit] ${name}: counting failed, letting the request through:`, err.message);
      return next();
    }
    if (Math.random() * PRUNE_EVERY < 1) prune();

    res.set('RateLimit-Limit', String(limit));
    res.set('RateLimit-Remaining', String(Math.max(0, limit - hits)));
    res.set('RateLimit-Reset', String(resetIn));
    if (hits > limit) {
      res.set('Retry-After', String(resetIn));
      return next(new AppError('RATE_LIMITED', undefined, { retryAfterSeconds: resetIn }));
    }
    next();
  };
}

/** The caller's IP address (Express works it out using the 'trust proxy' setting). */
const byIp = (req) => req.ip || null;

/** Signed-in callers by their token, everyone else by IP. Hashed before it is stored. */
const byCaller = (req) => {
  const auth = req.get('authorization');
  return auth && /^Bearer\s+\S+/i.test(auth) ? `token:${auth.trim()}` : `ip:${req.ip}`;
};

/** The account being logged in to: email (lower case) or phone digits. */
const byLoginAccount = (req) => {
  const b = req.body || {};
  if (typeof b.email === 'string' && b.email.trim()) return `email:${b.email.trim().toLowerCase()}`;
  if (typeof b.phone === 'string' && b.phone.trim()) return `phone:${b.phone.replace(/\D/g, '').slice(-10)}`;
  return null;
};

const MIN = 60;
const limits = {
  // Password guessing: per IP, and per account so spreading over many IPs doesn't help.
  loginIp: rateLimit({ name: 'login-ip', limit: 30, windowSec: 15 * MIN, key: byIp }),
  loginAccount: rateLimit({ name: 'login-account', limit: 10, windowSec: 15 * MIN, key: byLoginAccount }),
  // Sign in with Google: start and callback.
  google: rateLimit({ name: 'google-ip', limit: 30, windowSec: 15 * MIN, key: byIp }),
  // Everything else in the API. Generous: the web app polls some pages every 15 s.
  api: rateLimit({
    name: 'api',
    limit: 600,
    windowSec: MIN,
    key: byCaller,
    skip: (req) => req.path.startsWith('/cron'), // has its own secret, called by schedulers
  }),
};

module.exports = { rateLimit, limits, byIp, byCaller, byLoginAccount, enabled };
