// Front-end build entry.
//   node build.js         production build, written to app/public/dist
//   node build.js --dev   start the Vite dev server (HMR) and keep running

const fs = require('fs');
const path = require('path');

const isDev = process.argv.includes('--dev');
process.env._ENV = process.env._ENV || (isDev ? 'local' : 'production');

const { frontendBuild } = require('@fsiaonma/elpis');

const startedAt = Date.now();
frontendBuild(process.env._ENV);

if (!isDev) {
  // elpis's frontendBuild returns no promise: a failed build only logs, and
  // the process still exits with 0. Before exiting, check that this run wrote
  // the page template; otherwise exit non-zero so that `npm start` does not
  // go on to start the server with a broken build.
  /** Real dashboard chunks are megabytes; a broken vendor-split stub is about 30 bytes. */
  const MIN_ENTRY_BYTES = 2048;

  /** True when the template names a dashboard script that exists and is a real bundle. */
  function dashboardBundleValid(root) {
    const tpl = fs.readFileSync(path.join(root, 'app/public/dist/entry.dashboard.tpl'), 'utf8');
    const match = tpl.match(/src="\/(dist\/prod\/js\/entry\.dashboard-[^"]+\.js)"/);
    if (!match) {
      return false;
    }
    const entry = path.join(root, 'app/public', match[1]);
    if (!fs.existsSync(entry) || fs.statSync(entry).size < MIN_ENTRY_BYTES) {
      return false;
    }
    return true;
  }

  process.on('beforeExit', () => {
    const root = process.cwd();
    const tpl = path.resolve(root, 'app/public/dist/entry.dashboard.tpl');
    const tplFresh = fs.existsSync(tpl) && fs.statSync(tpl).mtimeMs >= startedAt;
    if (!tplFresh) {
      console.error('\nFrontend build failed: app/public/dist/entry.dashboard.tpl was not produced. See the error above.\n');
      process.exitCode = 1;
      return;
    }
    if (!dashboardBundleValid(root)) {
      console.error(
        '\nFrontend build failed: dashboard JavaScript bundle is missing or looks like a broken vendor stub. See the error above.\n',
      );
      process.exitCode = 1;
    }
  });
}
