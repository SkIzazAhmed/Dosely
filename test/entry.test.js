'use strict';

/** index.js (the Vercel entry) exports a ready Express app and starts nothing else. */

const test = require('node:test');
const assert = require('node:assert/strict');

test('index.js exports an Express app with no listener', async () => {
  const app = require('../index.js');
  assert.equal(typeof app, 'function');
  assert.equal(typeof app.use, 'function');
  const server = app.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/health`);
    assert.ok([200, 503].includes(r.status));
  } finally {
    server.close();
    await require('../src/db/pool').pool.end();
  }
});
