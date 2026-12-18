/**
 * What `npm run export` writes: the page of one report, and the list page of
 * a gallery of reports. Everything is plain files, for any static host
 * (GitHub Pages serves the `docs/` directory as it is).
 */

const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');

const ID_PATTERN = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
const RUN_FILE_PATTERN = /^[A-Za-z0-9_-]{1,80}\.json$/;

/** The sections of a report, in the order and the colours the dossier shows them in. */
const SECTIONS = [
  { key: 'overview', color: '#68a5fc', en: 'Project overview', zh: '项目概览' },
  { key: 'domainMap', color: '#5ee6ff', en: 'Domain map', zh: '领域地图' },
  { key: 'modules', color: '#7fd1c1', en: 'Module knowledge', zh: '模块知识' },
  { key: 'rules', color: '#f87171', en: 'Business rules', zh: '业务规则' },
  { key: 'scenarios', color: '#c79bf2', en: 'Business scenarios', zh: '业务场景' },
  { key: 'dataApi', color: '#4ade80', en: 'Data & API', zh: '数据与接口' },
  { key: 'decisions', color: '#f2a0c4', en: 'Architecture decisions', zh: '架构决策' },
  { key: 'conventions', color: '#8b9bb8', en: 'Engineering conventions', zh: '工程约定' },
  { key: 'evolution', color: '#fbbf24', en: 'Project evolution', zh: '项目演进' },
  { key: 'onboarding', color: '#8b7bff', en: 'Onboarding', zh: '上手指南' },
  { key: 'gaps', color: '#fb923c', en: 'Gaps & risks', zh: '缺口与风险' },
];

class ExportError extends Error {}

function escapeHtml(text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** JSON that can sit inside a `<script>` element. */
function scriptJson(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

/** The directory name of a report: `owner-repo` for GitHub, the directory name otherwise. */
function slugOf(name) {
  const slug = String(name)
    .toLowerCase()
    .replaceAll(/[^a-z0-9._-]+/g, '-')
    .replaceAll(/^[-.]+|[-.]+$/g, '');
  return slug === '' ? 'report' : slug;
}

function readJson(file, what) {
  if (!fs.existsSync(file)) {
    throw new ExportError(`${what} was not found: ${file}`);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** The opening of a text: a sentence or two. */
/** Title on gallery cards; full `owner/repo` is kept in `name` and links. */
function displayRepoTitle(fullName) {
  if (fullName === 'vuejs/core') return 'Vue';
  const slash = fullName.lastIndexOf('/');
  return slash === -1 ? fullName : fullName.slice(slash + 1);
}

function opening(text, max = 240) {
  const flat = String(text || '').replaceAll('`', '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('。'));
  return stop > 90 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

/** The texts of a report in the language it was not written in; undefined when it has none. */
function otherLanguage(report) {
  return report.translations?.[report.language === 'zh' ? 'en' : 'zh'];
}

/** What the list page shows of one report. Kept in `gallery.json`, so that reports can be added one at a time. */
function summarize(report, reportBytes) {
  const knowledge = Array.isArray(report.knowledge) ? report.knowledge : [];
  const byId = new Map(knowledge.map((item) => [item.id, item]));
  const sectionOf = new Map();
  const sections = SECTIONS.map((section) => {
    const ids = (report.sections?.[section.key]?.knowledgeIds ?? []).filter((id) => byId.has(id));
    for (const id of ids) {
      if (!sectionOf.has(id)) sectionOf.set(id, section.key);
    }
    return { key: section.key, count: ids.length };
  });
  const relations = (report.relations ?? []).filter((relation) => byId.has(relation.fromId) && byId.has(relation.toId));
  const files = new Set();
  let evidence = 0;
  for (const item of knowledge) {
    for (const cited of item.evidence ?? []) {
      evidence += 1;
      files.add(cited.file);
    }
  }
  const first = byId.get(report.sections?.overview?.knowledgeIds?.[0]) ?? knowledge[0];
  const index = new Map(knowledge.map((item, position) => [item.id, position]));
  return {
    slug: slugOf(report.repo.name),
    id: report.id,
    name: report.repo.name,
    displayTitle: displayRepoTitle(report.repo.name),
    ...(report.repo.url ? { url: report.repo.url } : {}),
    commit: report.repo.commit ?? null,
    language: report.language ?? 'en',
    analysedAt: report.createdAt,
    headline: opening(first?.description),
    // The same opening in the report's other language, when it has been translated.
    ...(first && otherLanguage(report)?.knowledge?.[first.id]
      ? { headlineOther: opening(otherLanguage(report).knowledge[first.id].description) }
      : {}),
    items: knowledge.length,
    evidence,
    files: files.size,
    relations: relations.length,
    verified: knowledge.length > 0 ? Math.round((knowledge.filter((item) => item.status === 'verified').length / knowledge.length) * 100) : 0,
    sections,
    // A small picture of the report: one dot per item (the index of its section), one line per relation.
    dots: knowledge.map((item) => SECTIONS.findIndex((section) => section.key === sectionOf.get(item.id))),
    lines: relations.map((relation) => [index.get(relation.fromId), index.get(relation.toId)]),
    reportSha256: createHash('sha256').update(reportBytes).digest('hex'),
  };
}

/**
 * The page of one report: the built page, with the addresses of its files
 * pointed at `appBase` and with what the page needs to know about itself.
 */
function renderPage(builtHtml, { appBase, title, info }) {
  if (!builtHtml.includes('<!--context-static-->')) {
    throw new ExportError('The built page has no place for the export to write into. Is app/pages/static/index.html intact?');
  }
  return builtHtml
    .replaceAll('"./assets/', `"${appBase}assets/`)
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace('<!--context-static-->', `<script>window.__CONTEXT_STATIC__ = ${scriptJson(info)};</script>`);
}

/**
 * Write one report into `outDir`: the page, `meta.json`, `report.json` and `runs/`.
 * `report.json` and the run records are copied byte for byte: what the analysis wrote is what is published.
 */
function exportReport({ dataDir, id, outDir, appBase, builtHtml, indexUrl }) {
  if (!ID_PATTERN.test(id)) {
    throw new ExportError(`Not an analysis id: ${id}`);
  }
  const source = path.join(dataDir, 'analyses', id);
  const meta = readJson(path.join(source, 'meta.json'), `Analysis ${id}`);
  if (meta.status !== 'done') {
    throw new ExportError(`Analysis ${id} is ${meta.status}. Only finished analyses can be exported.`);
  }
  const reportFile = path.join(source, 'report.json');
  const report = readJson(reportFile, `The report of analysis ${id}`);
  if (report.schemaVersion !== 2) {
    throw new ExportError(`Analysis ${id} is not a knowledge report (schema v2).`);
  }
  const reportBytes = fs.readFileSync(reportFile);

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'report.json'), reportBytes);
  fs.writeFileSync(path.join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);

  const runsDir = path.join(source, 'runs');
  const runs = fs.existsSync(runsDir) ? fs.readdirSync(runsDir).filter((name) => RUN_FILE_PATTERN.test(name)).sort() : [];
  if (runs.length > 0) {
    fs.mkdirSync(path.join(outDir, 'runs'));
    for (const name of runs) {
      fs.copyFileSync(path.join(runsDir, name), path.join(outDir, 'runs', name));
    }
  }

  const info = { id, runs: runs.map((name) => name.slice(0, -'.json'.length)), ...(indexUrl ? { indexUrl } : {}) };
  fs.writeFileSync(
    path.join(outDir, 'index.html'),
    renderPage(builtHtml, { appBase, title: `${displayRepoTitle(report.repo.name)} · Elpis Context`, info }),
  );
  return summarize(report, reportBytes);
}

/** Copy the built files shared by the pages into `appDir`, which is replaced. */
function copyApp(buildDir, appDir) {
  fs.rmSync(appDir, { recursive: true, force: true });
  fs.mkdirSync(appDir, { recursive: true });
  fs.cpSync(path.join(buildDir, 'assets'), path.join(appDir, 'assets'), { recursive: true });
}

/** `added` put into `existing`: a report of the same repository replaces the one that was there. */
function mergeEntries(existing, added) {
  const bySlug = new Map();
  for (const entry of [...existing, ...added]) {
    bySlug.set(entry.slug, entry);
  }
  return [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Files under `dir` that contain one of `secrets`. An export must hold none. */
function filesContaining(dir, secrets) {
  const needles = secrets.filter((secret) => secret.length >= 8).map((secret) => Buffer.from(secret, 'utf8'));
  const found = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && needles.length > 0) {
        const content = fs.readFileSync(full);
        if (needles.some((needle) => content.includes(needle))) {
          found.push(full);
        }
      }
    }
  };
  walk(dir);
  return found.sort();
}

// ---- the list page ---------------------------------------------------------

/** Both languages of one text; the page shows the one that was picked. */
function both(en, zh) {
  return `<span data-l="en">${en}</span><span data-l="zh">${zh}</span>`;
}

/** The items of a report as a small constellation: hubs in the middle, the rest spiralling out. */
function thumbnail(entry) {
  const count = entry.dots.length;
  if (count === 0) return '';
  const degree = new Array(count).fill(0);
  for (const [from, to] of entry.lines) {
    degree[from] += 1;
    degree[to] += 1;
  }
  const order = [...degree.keys()].sort((a, b) => degree[b] - degree[a] || a - b);
  const reach = 62 / Math.sqrt(count);
  const point = new Array(count);
  order.forEach((node, rank) => {
    const radius = reach * Math.sqrt(rank + 0.35);
    const angle = rank * 2.399963;
    point[node] = [80 + radius * Math.cos(angle), 80 + radius * Math.sin(angle)];
  });
  const lines = entry.lines
    .map(([from, to]) => {
      const [x1, y1] = point[from];
      const [x2, y2] = point[to];
      const mx = (x1 + x2) / 2 + (y2 - y1) * 0.16;
      const my = (y1 + y2) / 2 - (x2 - x1) * 0.16;
      return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`;
    })
    .join('');
  const dots = entry.dots
    .map((section, node) => {
      const color = SECTIONS[section]?.color ?? '#8b9bb8';
      const [x, y] = point[node];
      const r = Math.min(6, 2.4 + Math.sqrt(degree[node]) * 0.9);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(r * 2.6).toFixed(1)}" fill="${color}" opacity=".13"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${color}"/>`;
    })
    .join('');
  return `<svg class="thumb" viewBox="0 0 160 160" aria-hidden="true"><g fill="none" stroke="rgba(160,186,232,.24)" stroke-width=".7">${lines}</g>${dots}</svg>`;
}

function card(entry, position) {
  const slash = entry.name.lastIndexOf('/');
  const owner = slash === -1 ? '' : entry.name.slice(0, slash);
  const repo = entry.displayTitle || (slash === -1 ? entry.name : entry.name.slice(slash + 1));
  const lead = entry.sections.reduce((best, section, index) => (section.count > entry.sections[best].count ? index : best), 0);
  const coverage = entry.sections
    .map((section, index) => {
      const meta = SECTIONS[index];
      return `<i${section.count > 0 ? ` class="on" style="--s:${meta.color}"` : ''} title="${escapeHtml(meta.en)} · ${escapeHtml(meta.zh)}: ${section.count}"></i>`;
    })
    .join('');
  const covered = entry.sections.filter((section) => section.count > 0).length;
  const date = String(entry.analysedAt || '').slice(0, 10);
  return `
      <a class="card" href="./r/${escapeHtml(entry.slug)}/" style="--c:${SECTIONS[lead].color};--d:${position * 70}ms" data-report="${escapeHtml(entry.slug)}">
        ${thumbnail(entry)}
        <p class="card-top"><span>${escapeHtml(owner ? `${owner} /` : '')}</span><time>${escapeHtml(date)}</time></p>
        <h2>${escapeHtml(repo)}</h2>
        <p class="headline">${
          entry.headlineOther
            ? entry.language === 'zh'
              ? both(escapeHtml(entry.headlineOther), escapeHtml(entry.headline))
              : both(escapeHtml(entry.headline), escapeHtml(entry.headlineOther))
            : escapeHtml(entry.headline)
        }</p>
        <div class="coverage">${coverage}</div>
        <p class="covered">${both(`${covered} of ${entry.sections.length} sections covered`, `覆盖 ${entry.sections.length} 个章节中的 ${covered} 个`)}</p>
        <dl>
          <div><dt>${entry.items}</dt><dd>${both('knowledge items', '知识条目')}</dd></div>
          <div><dt>${entry.evidence}</dt><dd>${both('evidence citations', '证据引用')}</dd></div>
          <div><dt>${entry.relations}</dt><dd>${both('relations', '关联关系')}</dd></div>
          <div><dt>${entry.verified}<small>%</small></dt><dd>${both('verified', '已验证')}</dd></div>
        </dl>
        <p class="card-foot"><code>${entry.commit ? `@${escapeHtml(entry.commit.slice(0, 7))}` : ''}</code><span class="go">${both('Read the dossier', '阅读档案')} <b>→</b></span></p>
      </a>`;
}

const INDEX_STYLE = `
:root{--bg:#070b14;--surface:#0d1422;--surface-2:#121a2b;--line:rgba(160,186,232,.14);--line-2:rgba(160,186,232,.3);--ink:#e8eefc;--ink-2:#c3cee3;--ink-3:#8b9bb8;--ink-4:#5f6f8c;--accent:#68a5fc;
--mono:'SF Mono',ui-monospace,Menlo,Consolas,monospace;--serif:'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',Georgia,'Songti SC','Noto Serif CJK SC',serif;
--sans:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}
*{box-sizing:border-box}
html{background:var(--bg);color-scheme:dark}
body{margin:0;min-height:100vh;background:var(--bg);color:var(--ink);font:14px/1.5 var(--sans);-webkit-font-smoothing:antialiased}
html[data-lang=en] [data-l=zh],html[data-lang=zh] [data-l=en]{display:none}
a{color:inherit;text-decoration:none}
.bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:14px;height:52px;padding:0 32px;background:rgba(7,11,20,.82);backdrop-filter:saturate(160%) blur(14px);-webkit-backdrop-filter:saturate(160%) blur(14px);border-bottom:1px solid var(--line);font-size:13px}
.brand{display:inline-flex;align-items:center;gap:8px;font-weight:650;font-size:14px;letter-spacing:-.01em}
.brand svg{width:22px;height:22px;flex:none;display:block}
.bar .tag{padding-left:14px;border-left:1px solid var(--line);font-family:var(--mono);font-size:12px;color:var(--ink-3)}
.bar .sp{flex:1}
.nav{display:flex;gap:2px}
.nav a{padding:6px 11px;border-radius:7px;color:var(--ink-3);transition:color .2s,background .2s}
.nav a:hover{color:var(--ink);background:rgba(160,186,232,.08)}
.nav a.on{color:var(--ink)}
.seg{display:inline-flex;height:30px;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.seg button{padding:0 11px;border:0;background:none;font:12px var(--sans);color:var(--ink-3);cursor:pointer}
.seg button+button{border-left:1px solid var(--line)}
.seg button:hover{color:var(--ink)}
html[data-lang=en] .seg [data-set=en],html[data-lang=zh] .seg [data-set=zh]{background:var(--ink);color:var(--bg)}
.wrap{max-width:1320px;margin:0 auto;padding:0 32px}
.hero{position:relative;padding:96px 0 64px}
.hero::before{content:'';position:absolute;inset:0 -200px;pointer-events:none;background:radial-gradient(620px 360px at 78% 30%,rgba(104,165,252,.15),transparent 70%),radial-gradient(460px 320px at 20% 60%,rgba(139,123,255,.09),transparent 70%),radial-gradient(rgba(160,186,232,.16) 1px,transparent 1.2px) 0 0/26px 26px;-webkit-mask-image:radial-gradient(900px 480px at 70% 30%,#000 15%,transparent 78%);mask-image:radial-gradient(900px 480px at 70% 30%,#000 15%,transparent 78%)}
.hero>*{position:relative;animation:rise .9s cubic-bezier(.2,.7,.2,1) both}
.eyebrow{margin:0 0 24px;font:11px var(--mono);letter-spacing:.18em;text-transform:uppercase;color:var(--accent)}
h1{max-width:18ch;margin:0 0 20px;font:800 clamp(36px,4.4vw,52px)/1.08 var(--sans);letter-spacing:-.025em;text-wrap:balance}
html[data-lang=zh] h1{max-width:16em;line-height:1.25;letter-spacing:0;font-size:clamp(34px,5vw,48px)}
.sub{max-width:62ch;margin:0;font:17px/1.8 var(--sans);color:var(--ink-2);animation-delay:.08s}
.totals{display:flex;margin:56px 0 0;border-top:1px solid var(--line);animation-delay:.16s}
.totals div{flex:0 1 240px;padding:24px 24px 0 0}
.totals div+div{padding-left:24px;border-left:1px solid var(--line)}
.totals b{display:block;font:400 48px/1 var(--serif);letter-spacing:-.02em}
.totals span{display:block;margin-top:10px;font-size:12.5px;color:var(--ink-3)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(400px,1fr));gap:18px;padding-bottom:96px}
.card{position:relative;display:flex;flex-direction:column;min-height:440px;max-width:640px;padding:28px 28px 22px;border:1px solid var(--line);border-radius:22px;background:linear-gradient(180deg,var(--surface-2),var(--surface));overflow:hidden;transition:transform .35s cubic-bezier(.2,.7,.2,1),border-color .25s;animation:rise .8s cubic-bezier(.2,.7,.2,1) both;animation-delay:calc(.2s + var(--d))}
.card::before{content:'';position:absolute;inset:0;background:radial-gradient(360px 260px at 100% 0%,var(--c),transparent 70%);opacity:.1;transition:opacity .3s;pointer-events:none}
.card:hover{transform:translateY(-5px);border-color:var(--line-2)}
.card:hover::before{opacity:.2}
.card>*{position:relative}
.thumb{position:absolute!important;top:10px;right:10px;width:190px;height:190px;opacity:.9;transition:transform .6s cubic-bezier(.2,.7,.2,1)}
.card:hover .thumb{transform:rotate(14deg) scale(1.06)}
.card-top{display:flex;gap:16px;margin:0 0 14px;font:12px var(--mono);color:var(--ink-3)}
.card-top time{color:var(--ink-4)}
.card h2{max-width:calc(100% - 150px);margin:0 0 14px;font:700 28px/1.2 var(--sans);letter-spacing:-.02em;overflow-wrap:anywhere}
.headline{max-width:calc(100% - 120px);margin:0 0 26px;font-size:14.5px;line-height:1.65;color:var(--ink-2);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;line-clamp:4;overflow:hidden}
.coverage{display:grid;grid-template-columns:repeat(11,1fr);gap:4px;margin-top:auto}
.coverage i{height:6px;border-radius:3px;background:rgba(160,186,232,.12)}
.coverage i.on{background:var(--s)}
.covered{margin:10px 0 20px;font-size:12px;color:var(--ink-4)}
dl{display:flex;margin:0;border-top:1px solid var(--line)}
dl div{flex:1;padding:16px 12px 16px 0}
dl div+div{padding-left:14px;border-left:1px solid var(--line)}
dt{font:400 30px/1 var(--serif);font-variant-numeric:tabular-nums}
dt small{font-size:.5em;color:var(--ink-3);margin-left:1px}
dd{margin:6px 0 0;font-size:11.5px;color:var(--ink-3)}
.card-foot{display:flex;justify-content:space-between;align-items:center;margin:0;padding-top:16px;border-top:1px solid var(--line);font-size:13px}
.card-foot code{font:11.5px var(--mono);color:var(--ink-4)}
.go{color:var(--ink-2);transition:color .2s}
.go b{display:inline-block;font-weight:400;transition:transform .25s}
.card:hover .go{color:var(--accent)}
.card:hover .go b{transform:translateX(4px)}
.empty{padding:56px 0 120px;font:600 20px/1.4 var(--sans);color:var(--ink-3)}
footer{padding:28px 0 56px;border-top:1px solid var(--line);font-size:12.5px;color:var(--ink-4)}
footer p{max-width:80ch;margin:0}
@keyframes rise{from{opacity:0;transform:translateY(22px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
@media (max-width:640px){.nav a:not(.on){display:none}.bar,.wrap{padding-left:18px;padding-right:18px}.bar .tag{display:none}.hero{padding:56px 0 40px}.grid{grid-template-columns:1fr}.card{min-height:0;padding:22px 20px 18px}.card h2{font-size:24px}.thumb{width:140px;height:140px}.totals{flex-wrap:wrap}.totals div{flex:1 1 30%;padding-left:0!important;border-left:0!important}.totals b{font-size:36px}dt{font-size:24px}}
`;

const INDEX_SCRIPT = `
(function(){var k='elpis-context.language',r=document.documentElement,l;
try{l=localStorage.getItem(k)}catch(e){}
if(l!=='en'&&l!=='zh')l=/^zh/i.test(navigator.language||'')?'zh':'en';
function set(v){r.dataset.lang=v;r.lang=v==='zh'?'zh-CN':'en';try{localStorage.setItem(k,v)}catch(e){}}
set(l);
document.addEventListener('click',function(e){var b=e.target.closest('[data-set]');if(b)set(b.dataset.set)});
})();
`;

/** The list page of a gallery. It carries its own styles: one file, no build. */
function renderIndex(entries, { homeUrl } = {}) {
  const total = (key) => entries.reduce((sum, entry) => sum + (entry[key] ?? 0), 0);
  return `<!DOCTYPE html>
<html lang="en" data-lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Elpis Context — Gallery</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%233574e2'/%3E%3Cg fill='none' stroke='%23fff' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 7 24.5 11.5 16 16 7.5 11.5Z'/%3E%3Cpath d='M7.5 16 16 20.5 24.5 16'/%3E%3Cpath d='M7.5 20.5 16 25 24.5 20.5'/%3E%3C/g%3E%3C/svg%3E">
<meta name="description" content="Engineering knowledge dossiers of open-source projects, each item backed by evidence in the code. Generated by Elpis Context.">
<style>${INDEX_STYLE}</style>
</head>
<body>
<header class="bar">
  <a class="brand"${homeUrl ? ` href="${escapeHtml(homeUrl)}"` : ''}><svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="var(--accent)"/><g fill="none" stroke="var(--bg)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M16 7 24.5 11.5 16 16 7.5 11.5Z"/><path d="M7.5 16 16 20.5 24.5 16"/><path d="M7.5 20.5 16 25 24.5 20.5"/></g></svg>Elpis Context</a>
  <span class="tag">${both('Gallery', '画廊')}</span>
  <span class="sp"></span>
  ${
    homeUrl
      ? `<nav class="nav"><a href="${escapeHtml(homeUrl)}">${both('Home', '首页')}</a><a href="${escapeHtml(homeUrl)}#start">${both('Guide', '使用指南')}</a><a class="on" href="./">${both('Gallery', '画廊')}</a><a href="https://github.com/fsiaonma/elpis-context" rel="noopener noreferrer">GitHub</a></nav>`
      : ''
  }
  <div class="seg" role="group" aria-label="Language / 语言"><button type="button" data-set="en">EN</button><button type="button" data-set="zh">中文</button></div>
</header>
<main class="wrap">
  <section class="hero">
    <p class="eyebrow">${both('Engineering knowledge dossiers', '工程知识档案')}</p>
    <h1>${both('Understand the knowledge behind every project.', '理解每个项目背后的知识。')}</h1>
    <p class="sub">${both(
      'Each dossier is what Elpis Context learned from reading one repository: what it is, how it is divided, the rules it enforces and why it was built that way. Every item cites the files and lines it rests on.',
      '每份档案都是 Elpis Context 读完一个仓库后得到的知识：它是什么、如何划分、遵守哪些规则、为什么这样设计。每个条目都标明了所依据的文件与行号。',
    )}</p>
    <div class="totals">
      <div><b>${entries.length}</b><span>${both(entries.length === 1 ? 'dossier' : 'dossiers', '份档案')}</span></div>
      <div><b>${total('items')}</b><span>${both('knowledge items', '知识条目')}</span></div>
      <div><b>${total('evidence')}</b><span>${both('evidence citations', '证据引用')}</span></div>
    </div>
  </section>
  ${
    entries.length > 0
      ? `<section class="grid">${entries.map(card).join('')}
  </section>`
      : `<p class="empty">${both('No dossier has been published yet.', '还没有发布任何档案。')}</p>`
  }
  <footer><p>${both(
    'Dossiers are generated by Elpis Context and published as the analysis wrote them. Items the evidence check could not confirm are left out.',
    '档案由 Elpis Context 生成，按分析写出的原样发布；未通过证据校验的条目不会出现在其中。',
  )}</p></footer>
</main>
<script>${INDEX_SCRIPT}</script>
</body>
</html>
`;
}

module.exports = {
  ExportError,
  copyApp,
  exportReport,
  filesContaining,
  mergeEntries,
  renderIndex,
  renderPage,
  slugOf,
  summarize,
};
