'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const DIST = path.join(__dirname, '..', 'web', 'dist');

const NOT_BUILT = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Dosely</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem;color:#13203B}code{background:#EEF1F5;padding:2px 6px;border-radius:4px}</style></head>
<body><h1>The web app isn't built yet</h1><p>Run <code>npm run build:web</code> once (or just <code>npm start</code>, which builds it when it's missing), then reload this page.</p>
<p>The API is running. Server status is at <a href="/status">/status</a>.</p></body></html>`;

/**
 * Serves the built React app under /app. Files with a hash in their name are cached for a year;
 * any other path that a browser asks for gets index.html, so the app's own router handles it.
 */
function webApp({ dist = DIST } = {}) {
  const router = express.Router();
  router.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  router.use(express.static(dist, { index: false, maxAge: '1h' }));
  router.get('*', (req, res) => {
    const index = path.join(dist, 'index.html');
    if (!fs.existsSync(index)) return res.status(503).type('html').send(NOT_BUILT);
    res.set('Cache-Control', 'no-cache');
    res.sendFile(index);
  });
  return router;
}

module.exports = webApp;
module.exports.DIST = DIST;
