'use strict';

/** The web app at /app: built files, index.html for the app's own routes, and a clear page when it isn't built. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const webApp = require('../src/web');

function serve(dist) {
  const app = express();
  app.use('/app', webApp({ dist }));
  const server = app.listen(0);
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

test('serves index.html for app routes and hashed assets with a long cache', async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'dosely-dist-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Dosely</title><div id="root"></div>');
  fs.writeFileSync(path.join(dist, 'assets', 'index-abc123.js'), 'console.log(1)');
  const { server, base } = serve(dist);
  try {
    for (const p of ['/app/', '/app/doctor/find', '/app/shop/requests/12']) {
      const r = await fetch(base + p);
      assert.equal(r.status, 200, p);
      assert.match(await r.text(), /id="root"/);
      assert.equal(r.headers.get('cache-control'), 'no-store');
    }
    const js = await fetch(`${base}/app/assets/index-abc123.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('cache-control'), /max-age=31536000/);
    const missing = await fetch(`${base}/app/assets/nope.js`);
    assert.equal(missing.status, 404, 'a missing asset is a 404, not index.html');
  } finally {
    server.close();
  }
});

test('says how to build the app when web/dist is missing', async () => {
  const { server, base } = serve(path.join(os.tmpdir(), 'dosely-no-such-dist'));
  try {
    const r = await fetch(`${base}/app/`);
    assert.equal(r.status, 503);
    assert.match(await r.text(), /npm run build:web/);
  } finally {
    server.close();
  }
});

test('a new build of index.html is never answered with 304 Not Modified', async () => {
  // Vercel gives every deployed file the same date, and Vite's hashed names keep index.html
  // the same size, so a size+date ETag would match the old page and the browser would keep
  // HTML that points at a JS file the new deploy no longer has (a blank page).
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'dosely-dist-'));
  const index = path.join(dist, 'index.html');
  const fixed = new Date('2018-10-20T01:46:40Z');
  fs.writeFileSync(index, '<script src="/app/assets/index-AAAAAAAA.js"></script>');
  fs.utimesSync(index, fixed, fixed);
  const { server, base } = serve(dist);
  try {
    const first = await fetch(`${base}/app/`);
    await first.text();
    fs.writeFileSync(index, '<script src="/app/assets/index-BBBBBBBB.js"></script>');
    fs.utimesSync(index, fixed, fixed);
    const headers = {};
    if (first.headers.get('etag')) headers['If-None-Match'] = first.headers.get('etag');
    if (first.headers.get('last-modified')) headers['If-Modified-Since'] = first.headers.get('last-modified');
    const again = await fetch(`${base}/app/`, { headers });
    assert.equal(again.status, 200);
    assert.match(await again.text(), /index-BBBBBBBB\.js/);
    assert.match(again.headers.get('cache-control'), /no-store/);
  } finally {
    server.close();
  }
});
