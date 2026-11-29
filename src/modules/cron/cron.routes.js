'use strict';

/**
 * GET /cron/run[?daily=1] — run the background jobs once, for hosts without long-running
 * processes (Vercel). Needs `Authorization: Bearer <CRON_SECRET>`; Vercel Cron sends that header
 * itself when CRON_SECRET is set. Without CRON_SECRET the route is off (404).
 *
 * Every call: request/referral jobs (expiry, holds, reminders, patient SMS) and one pass of
 * SMS/email delivery. With daily=1 also the stock jobs (expiry scan, low-stock scan).
 * Each job takes its own advisory lock, so overlapping calls never run a job twice.
 */

const crypto = require('node:crypto');
const express = require('express');
const asyncHandler = require('../../shared/asyncHandler');
const { AppError } = require('../../shared/errors');
const jobs = require('../../jobs');
const retryNotifications = require('../../jobs/retryNotifications');

const router = express.Router();

function authorized(req) {
  const secret = process.env.CRON_SECRET || '';
  const given = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!secret || !given) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(given);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.get(
  '/run',
  asyncHandler(async (req, res) => {
    if (!process.env.CRON_SECRET) throw new AppError('ROUTE_NOT_FOUND');
    if (!authorized(req)) throw new AppError('UNAUTHENTICATED', 'Cron secret missing or wrong');
    const started = Date.now();
    const quiet = () => {};
    const out = { jobs: await jobs.runOnce({ log: quiet }) };
    out.notifications = await retryNotifications.runOnce();
    if (req.query.daily === '1' || req.query.daily === 'true') {
      await require('../../jobs/scheduler').runAll(quiet);
      out.stock = 'ran';
    }
    res.json({ ok: true, ms: Date.now() - started, ...out });
  })
);

module.exports = router;
