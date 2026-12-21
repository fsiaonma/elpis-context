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
:root{color-scheme:dark;--ec-bg:#070b14;--ec-surface:#0d1422;--ec-surface-2:#121a2b;--ec-line:rgba(160,186,232,.14);--ec-line-2:rgba(160,186,232,.3);--ec-ink:#e8eefc;--ec-ink-2:#c3cee3;--ec-ink-3:#8b9bb8;--ec-ink-4:#5f6f8c;--ec-accent:#68a5fc;--ec-accent-strong:#3574e2;--ec-on-accent:#070b14;--ec-ok:#4ade80;--ec-mono:'SF Mono',ui-monospace,Menlo,Consolas,monospace;--ec-sans:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}
*{box-sizing:border-box}
html{background:var(--ec-bg)}
body{margin:0;background:var(--ec-bg);color:var(--ec-ink);font-family:var(--ec-sans);font-size:14px;line-height:1.5;-webkit-font-smoothing:antialiased}
html[data-lang=en] [data-l=zh],html[data-lang=zh] [data-l=en],[hidden]{display:none!important}
::selection{background:rgba(104,165,252,.38);color:#fff}
a{color:inherit;text-decoration:none}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
p{margin:0}
.home{position:relative;min-height:100vh;overflow-x:clip;text-align:left}
.home::before{content:'';position:absolute;top:-220px;left:50%;width:1100px;height:620px;transform:translateX(-50%);background:radial-gradient(600px 420px at 66% 30%,rgba(139,123,255,.13),transparent 70%),radial-gradient(closest-side,rgba(104,165,252,.14),transparent);pointer-events:none}
.bar{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:14px;height:56px;padding:0 32px;background:rgba(7,11,20,.82);backdrop-filter:saturate(160%) blur(14px);-webkit-backdrop-filter:saturate(160%) blur(14px);border-bottom:1px solid var(--ec-line);font-size:13px}
.brand{display:inline-flex;align-items:center;gap:8px;font-weight:650;font-size:14px;letter-spacing:-.01em;white-space:nowrap}
.brand svg{width:22px;height:22px;flex:none;display:block}
.bar .sp{flex:1}
.nav{display:flex;gap:2px}
.nav a{padding:6px 12px;border-radius:7px;color:var(--ec-ink-3);transition:color .2s,background .2s;white-space:nowrap}
.nav a:hover{color:var(--ec-ink);background:rgba(160,186,232,.08)}
.nav a.on{color:var(--ec-ink)}
.seg{display:inline-flex;height:30px;border:1px solid var(--ec-line);border-radius:8px;overflow:hidden;flex-shrink:0}
.seg button{padding:0 11px;font-size:12px;color:var(--ec-ink-3);transition:color .15s,background .15s}
.seg button+button{border-left:1px solid var(--ec-line)}
.seg button:hover{color:var(--ec-ink)}
html[data-lang=en] .seg [data-set=en],html[data-lang=zh] .seg [data-set=zh]{background:var(--ec-ink);color:var(--ec-bg)}
.hero{position:relative;width:100%;max-width:1080px;margin:0 auto;padding:72px 32px 44px;animation:rise .7s cubic-bezier(.2,.7,.2,1) both}
.eyebrow{font-family:var(--ec-mono);font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--ec-accent)}
h1{margin:16px 0 0;max-width:18em;font-family:var(--ec-sans);font-size:clamp(32px,4.4vw,48px);font-weight:800;line-height:1.12;letter-spacing:-.025em;text-wrap:balance}
html[data-lang=zh] h1{line-height:1.25;letter-spacing:0;font-size:clamp(30px,4.2vw,44px)}
.lede{max-width:44em;margin-top:18px;font-size:16px;line-height:1.75;color:var(--ec-ink-2);text-wrap:pretty}
.list{position:relative;width:100%;max-width:1080px;margin:0 auto;padding:0 32px 96px;animation:rise .7s .08s cubic-bezier(.2,.7,.2,1) both}
.list-head{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;min-height:30px;padding-bottom:16px;border-bottom:1px solid var(--ec-line-2)}
.list-head h2{margin:0;font-family:var(--ec-mono);font-size:11px;font-weight:400;letter-spacing:.14em;text-transform:uppercase;color:var(--ec-ink-3)}
.count{font-family:var(--ec-mono);font-size:11px;color:var(--ec-ink-4)}
.list-head .spacer{flex:1}
.search{display:flex;align-items:center;gap:8px;width:220px;height:30px;padding:0 10px;border:1px solid var(--ec-line);border-radius:8px;color:var(--ec-ink-3);transition:border-color .15s}
.search:focus-within{border-color:var(--ec-line-2)}
.search svg{flex:none;width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round}
.search input{flex:1;min-width:0;border:0;outline:0;background:none;font:inherit;font-size:13px;color:var(--ec-ink)}
.search input::placeholder{color:var(--ec-ink-4)}
.rows{list-style:none;margin:0;padding:0}
.rows li{border-bottom:1px solid var(--ec-line)}
.row{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) 96px 104px 18px;align-items:center;column-gap:24px;margin:0 -16px;padding:20px 16px;border-radius:10px;transition:background .18s}
.row:hover,.row:focus-visible{background:rgba(104,165,252,.06);outline:0}
.row:hover .go,.row:focus-visible .go{color:var(--ec-accent);transform:translateX(3px)}
.row:hover .repo,.row:focus-visible .repo{color:#fff}
.row:focus-visible{box-shadow:inset 0 0 0 1px var(--ec-line-2)}
.who{min-width:0}
.name{display:flex;align-items:baseline;gap:8px;min-width:0;font-size:20px;font-weight:650;line-height:1.25;letter-spacing:-.015em;white-space:nowrap}
.name .owner{flex:none;font-family:var(--ec-mono);font-size:13px;font-weight:400;letter-spacing:0;color:var(--ec-ink-3)}
.name .repo{overflow:hidden;text-overflow:ellipsis;transition:color .18s}
.meta{display:flex;flex-wrap:wrap;gap:2px 8px;margin-top:5px;font-family:var(--ec-mono);font-size:11.5px;color:var(--ec-ink-4)}
.meta span+span::before{content:'·';margin-right:8px}
.what{min-width:0;font-size:13.5px}
.what .main{color:var(--ec-ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.what .sub{margin-top:4px;font-size:12px;color:var(--ec-ink-4)}
.status-pill{--tone:var(--ec-ok);justify-self:start;display:inline-flex;align-items:center;gap:7px;height:24px;padding:0 10px 0 9px;border:1px solid color-mix(in srgb,var(--tone) 32%,transparent);border-radius:999px;background:color-mix(in srgb,var(--tone) 9%,transparent);font-size:12px;line-height:1;color:var(--tone);white-space:nowrap}
.status-pill i{width:6px;height:6px;border-radius:50%;background:currentColor}
.when{font-size:12.5px;color:var(--ec-ink-3);text-align:right;white-space:nowrap}
.go{color:var(--ec-ink-4);transition:color .18s,transform .18s}
.blank{padding:72px 0 40px;text-align:center;font-size:13.5px;color:var(--ec-ink-3)}
.blank.quiet{color:var(--ec-ink-4)}
.ghost{height:32px;margin-top:16px;padding:0 16px;border:1px solid var(--ec-line-2);border-radius:8px;font-size:13px;color:var(--ec-ink-2);transition:color .15s,border-color .15s}
.ghost:hover{color:var(--ec-ink);border-color:var(--ec-ink-3)}
@keyframes rise{from{opacity:0;transform:translateY(14px)}}
@media (max-width:820px){.hero{padding:52px 20px 36px}.list{padding:0 20px 72px}.row{grid-template-columns:minmax(0,1fr) auto;row-gap:10px;column-gap:16px}.what{grid-column:1;grid-row:2}.status-pill{grid-column:2;grid-row:1;justify-self:end}.when{grid-column:2;grid-row:2}.go{display:none}.search{width:100%}.list-head .spacer{display:none}}
@media (max-width:720px){.bar{padding:0 18px;gap:10px}.nav a:not(.keep){display:none}}
@media (prefers-reduced-motion:reduce){.hero,.list{animation:none}.row .go{transition:none}}
`;

const INDEX_SCRIPT = `
(function(){
  var KEY='elpis-context.language',root=document.documentElement;
  var listSection=document.getElementById('list-section');
  var listCount=document.getElementById('list-count');
  var searchWrap=document.getElementById('search-wrap');
  var filterInput=document.getElementById('filter');
  var rowsEl=document.getElementById('rows');
  var stateLoading=document.getElementById('state-loading');
  var stateError=document.getElementById('state-error');
  var stateEmpty=document.getElementById('state-empty');
  var retryBtn=document.getElementById('retry-btn');
  var lang=root.dataset.lang==='zh'?'zh':'en',entries=[],query='',now=Date.now(),loaded=false;
  function setLang(v){
    lang=v==='zh'?'zh':'en';
    root.dataset.lang=lang;
    root.lang=lang==='zh'?'zh-CN':'en';
    try{localStorage.setItem(KEY,lang)}catch(_){}
    if(filterInput)filterInput.placeholder=lang==='zh'?'按名称筛选…':'Filter by name…';
    if(loaded)render();
  }
  setLang(lang);
  document.addEventListener('click',function(e){var b=e.target.closest('[data-set]');if(b)setLang(b.dataset.set)});
  if(filterInput)filterInput.addEventListener('input',function(){query=filterInput.value.trim().toLowerCase();if(loaded)render()});
  if(retryBtn)retryBtn.addEventListener('click',load);
  function formatDuration(ms){
    var total=Math.max(0,Math.round(ms/1000));
    if(total<60)return lang==='zh'?total+' 秒':total+' s';
    var m=Math.floor(total/60),s=total%60;
    return lang==='zh'?m+' 分 '+s+' 秒':m+' min '+s+' s';
  }
  function formatAgo(iso){
    var then=Date.parse(iso);
    if(Number.isNaN(then))return '';
    if(typeof Intl==='undefined'||!Intl.RelativeTimeFormat)return iso.slice(0,10);
    var fmt=new Intl.RelativeTimeFormat(lang==='zh'?'zh-CN':'en',{numeric:'auto'});
    var sec=Math.round((then-now)/1000);
    var steps=[['year',31536000],['month',2592000],['day',86400],['hour',3600],['minute',60]];
    for(var i=0;i<steps.length;i+=1){
      if(Math.abs(sec)>=steps[i][1])return fmt.format(Math.round(sec/steps[i][1]),steps[i][0]);
    }
    return fmt.format(0,'minute');
  }
  function formatFull(iso){
    var d=new Date(iso);
    return Number.isNaN(d.getTime())?'':d.toLocaleString(lang==='zh'?'zh-CN':'en');
  }
  function el(tag,cls,text){
    var n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text!==undefined)n.textContent=text;
    return n;
  }
  function render(){
    var shown=entries.filter(function(item){return !query||item.search.indexOf(query)!==-1});
    listCount.textContent=String(entries.length);
    listCount.hidden=entries.length===0;
    searchWrap.hidden=entries.length===0;
    stateLoading.hidden=true;
    stateError.hidden=true;
    if(shown.length===0){rowsEl.hidden=true;rowsEl.textContent='';stateEmpty.hidden=false;return}
    stateEmpty.hidden=true;
    rowsEl.textContent='';
    shown.forEach(function(item){
      var li=document.createElement('li');
      var link=el('a','row');
      link.href='./r/'+encodeURIComponent(item.slug)+'/';
      var who=el('div','who');
      var nameP=el('p','name');
      if(item.owner)nameP.appendChild(el('span','owner',item.owner+' /'));
      nameP.appendChild(el('span','repo',item.repo));
      who.appendChild(nameP);
      var metaP=el('p','meta');
      metaP.appendChild(el('span','','GitHub'));
      if(item.commit)metaP.appendChild(el('span','','@'+item.commit));
      who.appendChild(metaP);
      link.appendChild(who);
      var what=el('div','what');
      what.appendChild(el('p','main',lang==='zh'?item.items+' 条知识':item.items+' knowledge '+(item.items===1?'item':'items')));
      if(item.tookMs>0){var dur=formatDuration(item.tookMs);what.appendChild(el('p','sub',lang==='zh'?'耗时 '+dur:'took '+dur))}
      link.appendChild(what);
      var pill=el('span','status-pill');
      var dot=document.createElement('i');dot.setAttribute('aria-hidden','true');
      pill.appendChild(dot);
      pill.appendChild(document.createTextNode(lang==='zh'?'已完成':'done'));
      link.appendChild(pill);
      var when=el('time','when',formatAgo(item.createdAt));
      if(item.createdAt){when.dateTime=item.createdAt;when.title=formatFull(item.createdAt)}
      link.appendChild(when);
      var go=el('span','go','→');go.setAttribute('aria-hidden','true');
      link.appendChild(go);
      li.appendChild(link);
      rowsEl.appendChild(li);
    });
    rowsEl.hidden=false;
  }
  function fetchMeta(slug){
    return fetch('./r/'+encodeURIComponent(slug)+'/meta.json').then(function(r){return r.ok?r.json():null}).catch(function(){return null});
  }
  function load(){
    listSection.setAttribute('aria-busy','true');
    stateLoading.hidden=false;stateError.hidden=true;stateEmpty.hidden=true;rowsEl.hidden=true;
    fetch('./gallery.json')
      .then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json()})
      .then(function(data){
        var reports=Array.isArray(data.reports)?data.reports:[];
        return Promise.all(reports.map(function(entry){
          return fetchMeta(entry.slug).then(function(meta){
            var fullName=String((meta&&meta.repoName)||entry.name||'');
            var slash=fullName.indexOf('/');
            var createdAt=(meta&&meta.createdAt)||entry.analysedAt||'';
            var updatedAt=(meta&&meta.updatedAt)||'';
            var tookMs=createdAt&&updatedAt?Date.parse(updatedAt)-Date.parse(createdAt):0;
            return {
              slug:entry.slug,
              owner:slash>0?fullName.slice(0,slash):'',
              repo:slash>0?fullName.slice(slash+1):fullName,
              search:(fullName+' '+(entry.displayTitle||'')+' '+entry.slug).toLowerCase(),
              commit:String((meta&&meta.commit)||entry.commit||'').slice(0,7),
              items:typeof entry.items==='number'?entry.items:(meta&&meta.knowledgeCount)||0,
              createdAt:createdAt,
              createdTs:Date.parse(createdAt)||0,
              tookMs:tookMs>0?tookMs:0
            };
          });
        }));
      })
      .then(function(list){
        list.sort(function(a,b){return b.createdTs-a.createdTs});
        entries=list;loaded=true;now=Date.now();
        listSection.setAttribute('aria-busy','false');
        render();
      })
      .catch(function(){
        loaded=false;listSection.setAttribute('aria-busy','false');
        stateLoading.hidden=true;stateError.hidden=false;
      });
  }
  load();
  setInterval(function(){now=Date.now();if(loaded)render()},30000);
})();
`;

/** The list page of exported dossiers. Self-contained: one file, no build. */
function renderIndex(_entries, { homeUrl } = {}) {
  return `<!DOCTYPE html>
<html lang="en" data-lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>项目知识档案 — 在线体验</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%233574e2'/%3E%3Cg fill='none' stroke='%23fff' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 7 24.5 11.5 16 16 7.5 11.5Z'/%3E%3Cpath d='M7.5 16 16 20.5 24.5 16'/%3E%3Cpath d='M7.5 20.5 16 25 24.5 20.5'/%3E%3C/g%3E%3C/svg%3E">
<meta name="description" content="Engineering knowledge dossiers of repositories, each item backed by evidence in the code. Generated by Elpis Context.">
<script>(function(){var l;try{l=localStorage.getItem('elpis-context.language')}catch(_){}if(l!=='en'&&l!=='zh')l=/^zh/i.test(navigator.language||'')?'zh':'en';document.documentElement.dataset.lang=l;document.documentElement.lang=l==='zh'?'zh-CN':'en';})();</script>
<style>${INDEX_STYLE}</style>
</head>
<body>
<div class="home">
<header class="bar">
  <a class="brand"${homeUrl ? ` href="${escapeHtml(homeUrl)}"` : ''}><svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="var(--ec-accent)"/><g fill="none" stroke="var(--ec-on-accent)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M16 7 24.5 11.5 16 16 7.5 11.5Z"/><path d="M7.5 16 16 20.5 24.5 16"/><path d="M7.5 20.5 16 25 24.5 20.5"/></g></svg>Elpis Context</a>
  <span class="sp"></span>
  ${
    homeUrl
      ? `<nav class="nav"><a href="${escapeHtml(homeUrl)}">${both('Home', '首页')}</a><a href="${escapeHtml(homeUrl)}#start">${both('Guide', '使用指南')}</a><a class="on keep" href="./">${both('Live Demo', '在线体验')}</a><a class="keep" href="https://github.com/fsiaonma/elpis-context" rel="noopener noreferrer">GitHub</a><a href="https://github.com/fsiaonma/elpis" rel="noopener noreferrer">Elpis</a></nav>`
      : ''
  }
  <div class="seg" role="group" aria-label="Language / 语言"><button type="button" data-set="en">EN</button><button type="button" data-set="zh">中文</button></div>
</header>
<main>
  <section class="hero">
    <p class="eyebrow">${both('Engineering knowledge, with evidence', '带证据的工程知识')}</p>
    <h1>${both('Live Demo', '在线体验')}</h1>
    <p class="lede">${both(
      'Each dossier is what Elpis Context learned from reading one repository — domains, rules, scenarios, decisions — with every item citing the lines it rests on.',
      '每一份档案都是 Elpis Context 读完一个仓库后生成的项目知识：领域、规则、场景、决策，每一条都标明所依据的代码。',
    )}</p>
  </section>
  <section class="list" id="list-section" aria-busy="true">
    <header class="list-head">
      <h2>${both('Samples', '示例档案')}</h2>
      <span class="count" id="list-count" hidden></span>
      <span class="spacer"></span>
      <label class="search" id="search-wrap" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5"/></svg><input id="filter" type="search" autocomplete="off" spellcheck="false" placeholder="Filter by name…"></label>
    </header>
    <ul class="rows" id="rows" hidden></ul>
    <p class="blank quiet" id="state-loading">…</p>
    <div class="blank" id="state-error" hidden><p>${both('The list could not be loaded.', '列表加载失败。')}</p><button type="button" class="ghost" id="retry-btn">${both('Try again', '重试')}</button></div>
    <p class="blank" id="state-empty" hidden>${both('Nothing matches this filter.', '没有符合筛选条件的记录。')}</p>
  </section>
</main>
</div>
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
