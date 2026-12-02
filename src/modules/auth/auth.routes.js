'use strict';

const express = require('express');
const asyncHandler = require('../../shared/asyncHandler');
const { AppError } = require('../../shared/errors');
const { validate } = require('../../shared/validate');
const { verifyPassword, DUMMY_HASH, MAX_LENGTH } = require('../../shared/password');
const { signToken } = require('../../shared/jwt');
const config = require('../../config');
const { authenticate } = require('../../middleware/auth');
const { limits } = require('../../middleware/rateLimit');
const users = require('../users/users.service');
const doctors = require('../doctors/doctors.service');
const phones = require('../phones/phones.service');
const { tryNormalize } = require('../phones/phone.validator');
const googleAuth = require('./google.service');

const router = express.Router();

// POST /auth/login { email | phone, password } → { token, tokenType, expiresIn, user }
// Phone login uses the user's verified number (P6 makes it unique to one user).
router.post(
  '/login',
  limits.loginIp,
  limits.loginAccount,
  asyncHandler(async (req, res) => {
    const { email, phone, password } = validate(req.body, {
      email: { type: 'email' },
      phone: { type: 'string', max: 30 },
      password: { type: 'password', required: true, max: MAX_LENGTH },
    });
    if (!email && !phone) throw AppError.validation([{ field: 'email', issue: 'send email or phone' }]);

    let row = null;
    if (email) {
      row = await users.findForLogin(email);
    } else {
      const e164 = tryNormalize(phone);
      const userId = e164 ? await phones.findUserIdByVerifiedPhone(e164) : null;
      row = userId ? await users.findForLoginById(userId) : null;
    }
    const ok = await verifyPassword(password, row ? row.password_hash : DUMMY_HASH);
    if (!row || !ok) throw new AppError('INVALID_CREDENTIALS');
    if (!row.is_active) throw new AppError('ACCOUNT_INACTIVE');

    await users.recordLogin(row.id);
    const user = await users.getById(row.id);
    res.json({ token: signToken(user), tokenType: 'Bearer', expiresIn: config.auth.jwtExpiresIn, user });
  })
);

// GET /auth/me → { user, doctor?, google: { linked, email? } }
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const out = { user: req.user };
    if (req.user.role === 'DOCTOR') out.doctor = await doctors.getByUserId(req.user.id);
    out.google = await googleAuth.linkedIdentity(req.user.id);
    res.json(out);
  })
);

// ---------------------------------------------------------------------------
// Sign in with Google (OpenID Connect) — for users an ADMIN has already created
// ---------------------------------------------------------------------------

/** Send the browser back to the frontend with the result in the URL fragment (never sent to servers). */
function backToFrontend(res, redirectTo, fields) {
  const base = redirectTo.split('#')[0];
  res.redirect(302, `${base}#${new URLSearchParams(fields).toString()}`);
}

// GET /auth/google?redirect=<frontend url>  → 302 to Google's sign-in page
// GET /auth/google?json=true                → { url } instead of a redirect (for fetch() / testing)
router.get(
  '/google',
  limits.google,
  asyncHandler(async (req, res) => {
    const q = validate(req.query, {
      redirect: { type: 'string', max: 500 },
      json: { type: 'boolean' },
    });
    const { url } = await googleAuth.start({ redirectTo: q.redirect });
    if (q.json) return res.json({ url });
    res.redirect(302, url);
  })
);

// GET /auth/google/callback?code=&state=  (Google sends the browser here)
//   with ?redirect at the start → 302 to <redirect>#token=…&expiresIn=…  (or #error=CODE)
//   without                    → { token, tokenType, expiresIn, user, linkedNow }
router.get('/google/callback', limits.google, async (req, res, next) => {
  try {
    const { user, token, linkedNow, redirectTo } = await googleAuth.finish(req.query);
    if (redirectTo) return backToFrontend(res, redirectTo, { token, tokenType: 'Bearer', expiresIn: config.auth.jwtExpiresIn });
    res.json({ token, tokenType: 'Bearer', expiresIn: config.auth.jwtExpiresIn, user, linkedNow });
  } catch (err) {
    if (err.redirectTo && err instanceof AppError) return backToFrontend(res, err.redirectTo, { error: err.code });
    next(err);
  }
});

module.exports = router;
