'use strict';

/**
 * Entry point for Vercel (and any other serverless host): exports the Express app.
 * It starts no listener and no background timers; on Vercel the jobs run through
 * GET /cron/run (see vercel.json and .github/workflows/cron.yml).
 * Locally, `npm start` still runs src/server.js, which listens and runs the jobs itself.
 */

// Vercel uses the first of app.js, index.js, …, src/app.js that requires express as the entry,
// so this line makes this file the entry rather than src/app.js (which exports a factory).
require('express');

module.exports = require('./src/app').createApp();
