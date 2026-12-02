'use strict';

const path = require('node:path');
const express = require('express');
const { pool } = require('./db/pool');
const asyncHandler = require('./shared/asyncHandler');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const { version } = require('../package.json');
const googleClient = require('./modules/auth/google.client');
const authRoutes = require('./modules/auth/auth.routes');
const webApp = require('./web');
const { limits } = require('./middleware/rateLimit');
const cronRoutes = require('./modules/cron/cron.routes');
const userRoutes = require('./modules/users/users.routes');
const doctorRoutes = require('./modules/doctors/doctors.routes');
const shopRoutes = require('./modules/shops/shops.routes');
const patientRoutes = require('./modules/patients/patients.routes');
const { phoneRouter } = require('./modules/phones/phones.routes');
const patientsService = require('./modules/patients/patients.service');
const phoneVerifyRoutes = require('./modules/phones/verify.routes');
const notificationRoutes = require('./modules/notifications/notifications.routes');
const requestRoutes = require('./modules/requests/request.routes');
const availabilityRoutes = require('./modules/inventory/availability.routes');
const referralRoutes = require('./modules/referrals/referral.routes');
const medicineRoutes = require('./modules/medicines/medicines.routes');
const genericRoutes = require('./modules/medicines/generics.routes');
const inventoryRoutes = require('./modules/inventory/inventory.routes');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Behind Vercel's proxy, take the client IP from X-Forwarded-For (Vercel sets it; clients can't spoof it there).
  if (process.env.TRUST_PROXY || process.env.VERCEL) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  app.use(express.json({ limit: '100kb' }));

  // Status: server, database and version. Browsers get a small page with a login; API clients get JSON.
  const STATUS_PAGE = path.join(__dirname, 'public', 'index.html');
  const status = asyncHandler(async (req, res) => {
    if (req.accepts(['html', 'json']) === 'json') {
      let db = 'up';
      try {
        await pool.query('SELECT 1');
      } catch {
        db = 'down';
      }
      return res.json({ name: 'Dosely', version, db, googleSignIn: googleClient.isConfigured() });
    }
    res.sendFile(STATUS_PAGE);
  });
  // Home: browsers go to the web app; API clients still get the status JSON.
  app.get('/', (req, res, next) => (req.accepts(['html', 'json']) === 'html' ? res.redirect(302, '/app/') : status(req, res, next)));
  app.get('/status', status);

  // The web app (React, built from /web into web/dist) for doctors, shop staff and admins.
  app.use('/app', webApp());

  app.get(
    '/health',
    asyncHandler(async (req, res) => {
      let db = 'up';
      try {
        await pool.query('SELECT 1');
      } catch {
        db = 'down';
      }
      res.status(db === 'up' ? 200 : 503).json({ status: db === 'up' ? 'ok' : 'degraded', db });
    })
  );

  // Rate limits for the API (pages, /status and /health above are not counted).
  app.use(limits.api);

  app.use('/auth', authRoutes);
  // Phone routes first so /users/:id/phones isn't swallowed by the /users router
  app.use('/users/:ownerId/phones', phoneRouter('USER'));
  app.use('/patients/:ownerId/phones', phoneRouter('PATIENT', {
    beforeAdd: (patientId) => patientsService.assertActive(patientId),
  }));
  app.use('/shops/:ownerId/phones', phoneRouter('SHOP'));
  app.use('/phones', phoneVerifyRoutes);
  app.use('/notifications', notificationRoutes);

  app.use('/users', userRoutes);
  app.use('/doctors', doctorRoutes);
  app.use('/shops', shopRoutes);
  app.use('/patients', patientRoutes);
  app.use('/requests', requestRoutes);
  app.use('/inventory', availabilityRoutes); // Anushka: availability lookup (C6)
  app.use('/referrals', referralRoutes); // Anushka: referrals (C7, C8)
  app.use('/medicines', medicineRoutes); // Rachana: catalog (B1–B3)
  app.use('/generics', genericRoutes);
  app.use('/shops', inventoryRoutes); // Rachana: /shops/:shopId/stock-in (B4–B7)

  app.use('/cron', cronRoutes); // serverless hosts: background jobs on a schedule (CRON_SECRET)

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
