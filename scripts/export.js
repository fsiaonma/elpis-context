#!/usr/bin/env node
/**
 * `npm run export`: write finished analyses as static files that any static
 * host can serve (scripts/lib/gallery.js does the work).
 *
 *   npm run export -- <analysisId> [--out <dir>]
 *       One report, complete in itself. Default: ./export/<name>/
 *
 *   npm run export -- --gallery <analysisId> [<analysisId> ...] [--out <dir>]
 *   npm run gallery                 (the same, with --all)
 *       Add reports to a gallery: a list page, one directory per report under
 *       r/, and one copy of the pages shared by all of them. Default:
 *       ./docs/gallery/, beside the home page of the site in ./docs/. Reports already in the gallery
 *       stay; one of the same repository is replaced. With --all, every
 *       finished analysis of a GitHub repository is added (the latest of each).
 *
 * The pages are built first, so an export always shows what the code in this
 * directory shows. Nothing of the analysed repository is run.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildStatic } = require('./lib/build-static.js');
const {
  ExportError,
  copyApp,
  exportReport,
  filesContaining,
  mergeEntries,
  renderIndex,
  slugOf,
} = require('./lib/gallery.js');

const ROOT = path.resolve(__dirname, '..');
const USAGE =
  'Usage:\n  npm run export -- <analysisId> [--out <dir>]\n  npm run export -- --gallery <analysisId> [<analysisId> ...] [--out <dir>]\n  npm run export -- --gallery --all [--out <dir>]';

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

/** A directory as it is best typed: relative when it is inside this one. */
function shown(dir) {
  const relative = path.relative(ROOT, dir);
  return relative === '' || relative.startsWith('..') ? dir : relative;
}

function parseArgs(argv) {
  const options = { gallery: false, all: false, out: undefined, ids: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--gallery') {
      options.gallery = true;
    } else if (arg === '--all') {
      options.all = true;
    } else if (arg === '--out') {
      index += 1;
      options.out = argv[index];
      if (!options.out) {
        fail('--out needs a directory.');
      }
    } else if (arg.startsWith('--')) {
      fail(`Unknown option: ${arg}\n\n${USAGE}`);
    } else {
      options.ids.push(arg);
    }
  }
  if (options.all && !options.gallery) {
    fail(`--all goes with --gallery.\n\n${USAGE}`);
  }
  if ((options.ids.length === 0 && !options.all) || (!options.gallery && options.ids.length > 1)) {
    fail(USAGE);
  }
  return options;
}

/** Keys and tokens from the local configuration and the environment. None of them may end up in an export. */
function configuredSecrets() {
  const secrets = new Set();
  const collect = (value, named) => {
    if (typeof value === 'string') {
      if (named && value.trim().length >= 8) secrets.add(value.trim());
    } else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        collect(inner, named || /key|token|secret|password/i.test(key));
      }
    }
  };
  try {
    collect(require(path.join(ROOT, 'config/config.local.js')), false);
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') {
      throw error;
    }
  }
  for (const [name, value] of Object.entries(process.env)) {
    if (/(_KEY|_TOKEN|_SECRET)$/i.test(name) && typeof value === 'string' && value.trim().length >= 8) {
      secrets.add(value.trim());
    }
  }
  return [...secrets];
}

/** The latest finished analysis of each GitHub repository. */
function allGithubAnalyses(dataDir) {
  const root = path.join(dataDir, 'analyses');
  const latest = new Map();
  for (const id of fs.existsSync(root) ? fs.readdirSync(root).sort() : []) {
    const file = path.join(root, id, 'meta.json');
    if (!fs.existsSync(file) || !fs.existsSync(path.join(root, id, 'report.json'))) continue;
    const meta = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (meta.status === 'done' && meta.source === 'github') {
      latest.set(meta.repoName, id);
    }
  }
  return [...latest.values()];
}

async function main() {
  process.chdir(ROOT);
  const options = parseArgs(process.argv.slice(2));

  const defaults = require(path.join(ROOT, 'config/config.default.js'));
  const dataDir = path.resolve(ROOT, defaults.context.dataDir);
  const secrets = configuredSecrets();
  const ids = options.all ? [...new Set([...allGithubAnalyses(dataDir), ...options.ids])] : options.ids;
  if (ids.length === 0) {
    fail('There is no finished analysis of a GitHub repository to publish yet.');
  }
  const metaOf = (id) => {
    const file = path.join(dataDir, 'analyses', id, 'meta.json');
    if (!fs.existsSync(file)) {
      fail(`Analysis ${id} was not found in ${shown(dataDir)}.`);
    }
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  };

  console.log('Building the pages…');
  const buildDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elpis-context-static-'));
  try {
    await buildStatic(buildDir);
    const builtHtml = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8');

    /** Stop, and leave nothing behind, when a key from the local configuration is in what was written. */
    const checkSecrets = (dir, written) => {
      const leaking = filesContaining(dir, secrets);
      if (leaking.length > 0) {
        for (const target of written) {
          fs.rmSync(target, { recursive: true, force: true });
        }
        fail(`Stopped: a key or token from the local configuration appears in\n  ${leaking.join('\n  ')}\nWhat this run wrote was removed.`);
      }
    };

    if (!options.gallery) {
      const id = ids[0];
      const meta = metaOf(id);
      const outDir = path.resolve(ROOT, options.out ?? path.join('export', slugOf(meta.repoName)));
      const entry = exportReport({ dataDir, id, outDir, appBase: './app/', builtHtml });
      copyApp(buildDir, path.join(outDir, 'app'));
      checkSecrets(outDir, [outDir]);
      console.log(`\nExported ${entry.name} (${entry.items} knowledge items, ${entry.evidence} evidence citations) to\n  ${outDir}`);
      if (meta.source === 'local') {
        console.log(`Note: this is a report of a local directory; it carries excerpts of its files and names its path (${meta.input}).`);
      }
      console.log(`\nTo look at it:  npx serve ${shown(outDir)}\n`);
      return;
    }

    // The site keeps its home page in docs/ and the gallery beside it.
    const outDir = path.resolve(ROOT, options.out ?? 'docs/gallery');
    const homeUrl = options.out ? undefined : '../';
    fs.mkdirSync(path.join(outDir, 'r'), { recursive: true });
    const listFile = path.join(outDir, 'gallery.json');
    const existing = fs.existsSync(listFile) ? JSON.parse(fs.readFileSync(listFile, 'utf8')).reports : [];

    const added = [];
    for (const id of ids) {
      const meta = metaOf(id);
      if (meta.source !== 'github') {
        fail(`Analysis ${id} is of a local directory. A gallery holds reports of GitHub repositories, which anyone can check against the code.`);
      }
      const entry = exportReport({
        dataDir,
        id,
        outDir: path.join(outDir, 'r', slugOf(meta.repoName)),
        appBase: '../../app/',
        builtHtml,
        indexUrl: homeUrl ? '../../../#analyses' : '../../',
      });
      added.push(entry);
      console.log(`  r/${entry.slug}/  ${entry.name}: ${entry.items} knowledge items, ${entry.evidence} evidence citations, ${entry.relations} relations`);
    }

    copyApp(buildDir, path.join(outDir, 'app'));
    const reports = mergeEntries(existing, added);
    fs.writeFileSync(listFile, `${JSON.stringify({ reports }, null, 2)}\n`);
    const indexHtml = homeUrl
      ? `<!DOCTYPE html>\n<html lang="en">\n<head>\n\t<meta charset="utf-8">\n\t<meta http-equiv="refresh" content="0; url=${homeUrl}#analyses">\n\t<link rel="canonical" href="https://fsiaonma.github.io/elpis-context/#analyses">\n\t<title>Redirect · 项目知识档案</title>\n\t<script>location.replace(${JSON.stringify(`${homeUrl}#analyses`)});</script>\n</head>\n<body>\n\t<p><a href="${homeUrl}#analyses">Analyses list</a></p>\n</body>\n</html>\n`
      : renderIndex(reports, { homeUrl });
    fs.writeFileSync(path.join(outDir, 'index.html'), indexHtml);
    // GitHub Pages runs Jekyll unless told not to; these are finished files.
    fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
    checkSecrets(outDir, added.map((entry) => path.join(outDir, 'r', entry.slug)));
    console.log(`\nThe gallery at ${shown(outDir)}/ now has ${reports.length} report(s).`);
    console.log(`To look at it:  npx serve ${shown(outDir)}\n`);
  } catch (error) {
    if (error instanceof ExportError) {
      fail(error.message);
    }
    throw error;
  } finally {
    fs.rmSync(buildDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
