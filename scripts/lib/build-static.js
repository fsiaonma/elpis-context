/**
 * Builds the pages of an exported report (app/pages/static) on their own:
 * one small bundle with relative addresses, which works from any directory
 * of any static host and carries nothing of the dashboard.
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '../..');

/** The directory of the installed Elpis package. Its `package.json` is not among its exports, so it is looked for. */
function elpisRoot() {
  let dir = path.dirname(require.resolve('@fsiaonma/elpis'));
  while (!fs.existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error('The installed @fsiaonma/elpis package was not found.');
    }
    dir = parent;
  }
  return dir;
}

/** Writes `index.html` and `assets/` into `outDir`, which is emptied first. */
async function buildStatic(outDir) {
  const elpisDir = elpisRoot();
  const fromElpis = (request) => require.resolve(request, { paths: [ROOT, elpisDir] });

  const { build } = await import(pathToFileURL(fromElpis('vite')).href);
  const vuePlugin = require(fromElpis('@vitejs/plugin-vue'));
  const vue = vuePlugin.default || vuePlugin;
  // The aliases the dashboard pages are written with ($elpisCommon, …).
  const { baseConfig } = require(path.join(elpisDir, 'app/vite/config/vite.base.js'));
  const depsFallback = require(path.join(elpisDir, 'app/vite/plugins/elpis-deps-fallback-plugin.js'));

  await build({
    configFile: false,
    root: path.join(ROOT, 'app/pages/static'),
    base: './',
    logLevel: 'warn',
    plugins: [depsFallback(), vue()],
    resolve: baseConfig.resolve,
    css: baseConfig.css,
    build: {
      outDir,
      emptyOutDir: true,
      chunkSizeWarningLimit: 2000,
    },
  });
}

module.exports = { buildStatic };
