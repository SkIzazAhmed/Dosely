'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const DIST = path.join(__dirname, '..', 'web', 'dist');

// Written out in full (fixed folder + variable file) so Vercel's file tracing bundles all of web/dist
// into the function; a path built from a variable folder would leave the files behind.
const inDist = (dist, rel) => (dist === DIST ? path.join(__dirname, '..', 'web', 'dist', rel) : path.join(dist, rel));

const NOT_BUILT = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Dosely</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem;color:#13203B}code{background:#EEF1F5;padding:2px 6px;border-radius:4px}</style></head>
<body><h1>The web app isn't built yet</h1><p>Run <code>npm run build:web</code> once (or just <code>npm start</code>, which builds it when it's missing), then reload this page.</p>
<p>The API is running. Server status is at <a href="/status">/status</a>.</p></body></html>`;

const YEAR = 'public, max-age=31536000, s-maxage=31536000, immutable';

/**
 * Serves the built React app under /app with res.sendFile (not express.static, which Vercel ignores).
 * Files with a hash in their name (assets/) are cached for a year, other files for an hour,
 * and any other path a browser asks for gets index.html so the app's own router handles it.
 */
function webApp({ dist = DIST } = {}) {
  const router = express.Router();

  const send = (res, rel, cache, next, extra = {}) => {
    const file = inDist(dist, rel);
    if (!file.startsWith(dist + path.sep)) return next();
    res.sendFile(file, { dotfiles: 'deny', headers: { 'Cache-Control': cache }, ...extra }, (err) => {
      if (err && !res.headersSent) next(err.status === 404 || err.code === 'ENOENT' ? undefined : err);
    });
  };

  router.get('/assets/*', (req, res, next) => {
    send(res, req.path.slice(1), YEAR, () => res.status(404).type('text').send('Not found'));
  });

  router.get('*', (req, res, next) => {
    if (!fs.existsSync(inDist(dist, 'index.html'))) return res.status(503).type('html').send(NOT_BUILT);
    const rel = decodeURIComponent(req.path).replace(/^\/+/, '');
    const full = inDist(dist, rel);
    const isFile = rel && full.startsWith(dist + path.sep) && fs.existsSync(full) && fs.statSync(full).isFile();
    if (isFile && rel !== 'index.html') return send(res, rel, 'public, max-age=3600', next);
    // index.html names this build's JS file, so it must never be reused from an old deploy.
    // Vercel gives every file the same date and index.html keeps the same size, so the default
    // size+date ETag / Last-Modified would answer 304 and leave the browser on a blank page.
    send(res, 'index.html', 'no-store', next, { etag: false, lastModified: false });
  });

  return router;
}

module.exports = webApp;
module.exports.DIST = DIST;
