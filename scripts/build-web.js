'use strict';

/**
 * Builds the React app in /web into web/dist.
 *   node scripts/build-web.js          build when web/dist is missing or older than the source (used by `npm start`)
 *   node scripts/build-web.js --force  always rebuild (`npm run build:web`)
 * Installs web/node_modules first when they're missing.
 * On Vercel this runs as `vercel-build`; web/dist is then bundled into the function and served by src/web.js.
 */
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const web = path.join(__dirname, '..', 'web');
const force = process.argv.includes('--force');

/** Newest modification time of any file under dir (skips node_modules and dist). */
function newest(dir) {
  let t = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist') continue;
    const p = path.join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? newest(p) : fs.statSync(p).mtimeMs);
  }
  return t;
}

const built = path.join(web, 'dist', 'index.html');
if (!force && fs.existsSync(built) && fs.statSync(built).mtimeMs >= newest(web)) process.exit(0);

const run = (cmd) => execSync(cmd, { cwd: web, stdio: 'inherit' });
try {
  if (!fs.existsSync(path.join(web, 'node_modules'))) {
    console.log('[web] installing packages…');
    run(fs.existsSync(path.join(web, 'package-lock.json')) ? 'npm ci --no-audit --no-fund' : 'npm install --no-audit --no-fund');
  }
  console.log('[web] building the app…');
  run('npm run build');
} catch (err) {
  console.error('[web] build failed. The API still starts; /app will say the app is not built.');
  if (force) process.exit(1);
}
