// Build a single-column, print-ready HTML document for exporting a knowledge
// dossier to PDF — structured specifically for downstream RAG ingestion (e.g.
// elpis-rag's page-by-page pdf-parse + fixed/structure chunking).
//
// Pure ES module with no server or Vue dependency so the same code runs in the
// dashboard, in a static GitHub Pages export, and in Node tests.

import { buildModel, displayRepoTitle, formatSpan, localizeReport } from './model.js';

const MAX_SOURCE_CHARS = 500_000;
const RUN_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderInline(text) {
  const parts = String(text ?? '').split(/(`[^`\n]+`)/g);
  return parts
    .map((part) => {
      if (part.length >= 2 && part.startsWith('`') && part.endsWith('`')) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      }
      return escapeHtml(part);
    })
    .join('');
}

function renderParagraphs(text) {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';
  return normalized
    .split(/\n{2,}/)
    .map((block) => `<p>${renderInline(block).replaceAll('\n', '<br>')}</p>`)
    .join('\n');
}

function formatLines(startLine, endLine) {
  if (!startLine) return '';
  return endLine && endLine !== startLine ? `:${startLine}-${endLine}` : `:${startLine}`;
}

function mergeLineMap(lineMap) {
  const numbers = [...lineMap.keys()].sort((a, b) => a - b);
  const ranges = [];
  let current = null;
  for (const num of numbers) {
    const line = lineMap.get(num) ?? '';
    if (current && num === current.endLine + 1) {
      current.endLine = num;
      current.lines.push(`${num} | ${line}`);
    } else {
      current = { startLine: num, endLine: num, lines: [`${num} | ${line}`] };
      ranges.push(current);
    }
  }
  return ranges.map((range) => ({
    startLine: range.startLine,
    endLine: range.endLine,
    lineCount: range.lines.length,
    text: range.lines.join('\n'),
  }));
}

function filePriority(filePath, citedCounts) {
  const lower = filePath.toLowerCase();
  if (/^(readme|contributing|architecture|design|deploy|changelog)/.test(lower)) return 0;
  if (/^(package\.json|pyproject\.toml|cargo\.toml|go\.mod|tsconfig\.json|composer\.json|pom\.xml)$/.test(lower)) return 1;
  if (lower.startsWith('docs/') || lower.endsWith('.md')) return 2;
  if ((citedCounts.get(filePath) || 0) > 0) return 3;
  return 4;
}

/** Collect unique agent run IDs referenced by a report. */
export function collectRunIds(report) {
  const ids = new Set();
  for (const item of report?.knowledge ?? []) {
    if (typeof item?.runId === 'string' && RUN_ID_RE.test(item.runId)) {
      ids.add(item.runId);
    }
  }
  for (const item of report?.rejected ?? []) {
    if (typeof item?.runId === 'string' && RUN_ID_RE.test(item.runId)) {
      ids.add(item.runId);
    }
  }
  return [...ids];
}

/**
 * Extract and deduplicate supplementary repository context from saved agent runs:
 * static facts, explored directory listings, agent final summaries, search hits,
 * and contiguous verbatim source excerpts read by the agents.
 */
export function extractRunExtras(runs, options = {}) {
  const maxSourceChars = options.maxSourceChars ?? MAX_SOURCE_CHARS;
  const citedCounts = options.citedCounts ?? new Map();

  let rootFacts = null;
  const subFacts = new Map();
  const directories = new Map();
  const agentRuns = [];
  const seenRunIds = new Set();
  const fileLineMaps = new Map();
  const fileTotals = new Map();
  const searchHits = [];
  const seenQueries = new Set();

  for (const run of runs ?? []) {
    if (!run || typeof run !== 'object') continue;
    if (run.runId && seenRunIds.has(run.runId)) continue;
    if (run.runId) seenRunIds.add(run.runId);

    const skillCounts = {};
    for (const step of run.steps ?? []) {
      if (step?.type !== 'skill' || !step.name) continue;
      skillCounts[step.name] = (skillCounts[step.name] || 0) + 1;
      const result = step.result;
      if (!result || typeof result !== 'object') continue;

      if (step.name === 'static-facts') {
        const dirPath = typeof result.path === 'string' ? result.path : '';
        if (dirPath === '') {
          if (!rootFacts) {
            rootFacts = result;
          } else {
            rootFacts = {
              ...rootFacts,
              repository: rootFacts.repository || result.repository,
              languages: rootFacts.languages?.length ? rootFacts.languages : result.languages,
              stack: rootFacts.stack?.length ? rootFacts.stack : result.stack,
              manifests: rootFacts.manifests?.length ? rootFacts.manifests : result.manifests,
              children: rootFacts.children?.length ? rootFacts.children : result.children,
              imports: rootFacts.imports?.available ? rootFacts.imports : result.imports,
            };
          }
        } else if (!subFacts.has(dirPath)) {
          subFacts.set(dirPath, result);
        }
      } else if (step.name === 'list-dir' && typeof result.path === 'string' && Array.isArray(result.entries)) {
        if (!directories.has(result.path)) {
          directories.set(result.path, result.entries);
        }
      } else if (step.name === 'read-file' && typeof result.path === 'string' && typeof result.content === 'string') {
        if (Number.isFinite(result.totalLines)) {
          fileTotals.set(result.path, result.totalLines);
        }
        let lineMap = fileLineMaps.get(result.path);
        if (!lineMap) {
          lineMap = new Map();
          fileLineMaps.set(result.path, lineMap);
        }
        const fallbackStart = Number.isFinite(result.startLine) ? result.startLine : 1;
        const rawLines = result.content.replace(/\r\n/g, '\n').split('\n');
        rawLines.forEach((rawLine, index) => {
          const match = rawLine.match(/^\s*(\d+)\|\s?(.*)$/);
          if (match) {
            lineMap.set(Number(match[1]), match[2]);
          } else if (rawLine !== '' || index < rawLines.length - 1) {
            lineMap.set(fallbackStart + index, rawLine);
          }
        });
      } else if (step.name === 'search-code') {
        const query = String(step.args?.query ?? step.args?.pattern ?? '').trim();
        const matches = Array.isArray(result.matches) ? result.matches : [];
        if (query && matches.length > 0 && !seenQueries.has(query)) {
          seenQueries.add(query);
          searchHits.push({ query, matches: matches.slice(0, 20), total: result.total ?? matches.length });
        }
      }
    }

    agentRuns.push({
      runId: run.runId || '',
      agentName: run.agentName || 'agent',
      steps: Array.isArray(run.steps) ? run.steps.length : 0,
      skills: skillCounts,
      output: typeof run.output === 'string' ? run.output.trim() : '',
    });
  }

  // Merge and sort read-file excerpts, prioritizing key docs/manifests/cited files
  // only when the total text exceeds `maxSourceChars`.
  const allFiles = [...fileLineMaps.entries()].map(([filePath, lineMap]) => {
    const ranges = mergeLineMap(lineMap);
    const chars = ranges.reduce((sum, r) => sum + r.text.length, 0);
    return {
      path: filePath,
      totalLines: fileTotals.get(filePath) ?? null,
      lineCount: lineMap.size,
      chars,
      ranges,
    };
  });

  const totalRawChars = allFiles.reduce((sum, f) => sum + f.chars, 0);
  let sourceFiles;
  let omittedFiles = 0;

  if (totalRawChars <= maxSourceChars) {
    sourceFiles = allFiles.sort((a, b) => a.path.localeCompare(b.path));
  } else {
    const ordered = [...allFiles].sort((a, b) => {
      const pa = filePriority(a.path, citedCounts);
      const pb = filePriority(b.path, citedCounts);
      if (pa !== pb) return pa - pb;
      const ca = citedCounts.get(a.path) || 0;
      const cb = citedCounts.get(b.path) || 0;
      if (ca !== cb) return cb - ca;
      return a.path.localeCompare(b.path);
    });
    sourceFiles = [];
    let used = 0;
    for (const file of ordered) {
      if (used + file.chars > maxSourceChars && sourceFiles.length > 0) {
        omittedFiles += 1;
        continue;
      }
      sourceFiles.push(file);
      used += file.chars;
    }
    sourceFiles.sort((a, b) => a.path.localeCompare(b.path));
  }

  return {
    staticFacts: rootFacts,
    subFacts: [...subFacts.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    directories: [...directories.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    agentRuns,
    sourceFiles,
    omittedFiles,
    totalSourceLines: sourceFiles.reduce((sum, f) => sum + f.lineCount, 0),
    searchHits,
  };
}

const LABELS = {
  zh: {
    docSuffix: '工程知识库',
    kicker: 'Elpis Context · RAG 知识库导出',
    coverNote:
      '本文档为面向知识库检索（如 elpis-rag）整理的单栏结构化 PDF。除档案正文外，还汇总了逐字代码证据、双语对照、条目关联关系、文件反向索引、静态事实（语言/技术栈/目录/依赖）、Agent 分析摘要，以及分析过程中实际读取并去重合并的源码片段。',
    toc: '目录',
    metaRepo: '仓库',
    metaUrl: '地址',
    metaCommit: '提交',
    metaBranch: '分支',
    metaAnalysed: '分析时间',
    metaDuration: '耗时',
    metaAnalysisId: '分析 ID',
    metaLang: '主语言',
    metaBilingual: '双语对照',
    metaBilingualYes: '已包含（中英双语）',
    metaBilingualNo: '未包含',
    metaCounts: '规模统计',
    metaItems: '条知识',
    metaVerified: '已验证',
    metaInferred: '推断',
    metaEvidence: '处证据引用',
    metaRelations: '条关联关系',
    metaCitedFiles: '个被引用文件',
    metaRuns: '次 Agent 运行',
    metaSourceFiles: '个源码文件片段',
    metaSourceLines: '行',
    partStatic: '一、仓库画像与静态事实',
    repoTotals: '仓库规模',
    filesUnit: '个文件',
    linesUnit: '行代码',
    stack: '技术栈',
    languages: '语言分布',
    manifests: '清单文件',
    externalPackages: '外部依赖包（按引用文件数）',
    importersUnit: '个文件引用',
    mostImported: '被引用最多的内部文件',
    importedBy: '被引用',
    importsOut: '引用外部/内部',
    betweenDirs: '目录间依赖关系',
    topTree: '顶层目录结构',
    exploredDirs: '已探索子目录清单',
    partDomains: '二、领域地图总览',
    partKnowledge: '三、工程知识详情',
    emptySection: '本章节暂无知识条目。',
    id: 'ID',
    category: '分类',
    source: '来源',
    status: '状态',
    confidence: '置信度',
    domain: '所属领域',
    entities: '关联实体',
    sources: '来源文件',
    altLangLabel: 'English 对照',
    relatedItems: '关联知识条目',
    evidence: '代码证据（逐字引用）',
    partRelations: '四、知识关联关系全表',
    partFileIndex: '五、文件 → 知识条目反向索引',
    fileIndexIntro: '按被引用次数排序。当提问涉及某个具体文件时，可直接据此定位所有关联知识条目与行号。',
    citationsUnit: '处引用',
    partRuns: '六、Agent 分析运行摘要',
    runSteps: '步',
    runSkills: '工具调用',
    runOutput: '最终总结',
    partSources: '七、分析读取的源码片段（去重合并）',
    sourcesIntro:
      '以下为各分析 Agent 在阅读仓库时通过 read-file 实际读取的源码，已按文件与行号去重并合并为连续区间，便于知识库回答具体实现细节。',
    sourcesOmitted: '注：因超出单文件体积上限，另有 {count} 个低优先级文件未收录。',
    linesRange: '行',
    totalLines: '共',
    partExtras: '八、补充记录',
    rejectedTitle: '未通过证据校验的条目',
    rejectedReason: '原因',
    snippetsTitle: '附带代码片段',
    searchTitle: '代码搜索命中记录',
    graphsTitle: '图谱数据摘要',
    footer: '由 Elpis Context 生成 · 只读快照分析，所有证据均对照提交原文校验。',
  },
  en: {
    docSuffix: 'Engineering Knowledge Base',
    kicker: 'Elpis Context · RAG Knowledge Base Export',
    coverNote:
      'This document is a single-column, structured PDF formatted for RAG ingestion (such as elpis-rag). Beyond the rendered dossier, it bundles verbatim evidence snippets, bilingual parallel text, full relation edges, a file-to-knowledge reverse index, static facts (languages, stack, directory tree, imports), agent run summaries, and deduplicated source file excerpts inspected during analysis.',
    toc: 'Contents',
    metaRepo: 'Repository',
    metaUrl: 'URL',
    metaCommit: 'Commit',
    metaBranch: 'Branch',
    metaAnalysed: 'Analysed at',
    metaDuration: 'Duration',
    metaAnalysisId: 'Analysis ID',
    metaLang: 'Primary language',
    metaBilingual: 'Bilingual text',
    metaBilingualYes: 'Included (EN + ZH)',
    metaBilingualNo: 'Not included',
    metaCounts: 'Summary',
    metaItems: 'knowledge items',
    metaVerified: 'verified',
    metaInferred: 'inferred',
    metaEvidence: 'evidence citations',
    metaRelations: 'relations',
    metaCitedFiles: 'cited files',
    metaRuns: 'agent runs',
    metaSourceFiles: 'source file excerpts',
    metaSourceLines: 'lines',
    partStatic: '1. Repository Profile & Static Facts',
    repoTotals: 'Repository size',
    filesUnit: 'files',
    linesUnit: 'lines',
    stack: 'Tech stack',
    languages: 'Languages',
    manifests: 'Manifests',
    externalPackages: 'External packages (by importer count)',
    importersUnit: 'importers',
    mostImported: 'Most imported internal files',
    importedBy: 'imported by',
    importsOut: 'imports',
    betweenDirs: 'Dependencies between directories',
    topTree: 'Top-level layout',
    exploredDirs: 'Explored subdirectories',
    partDomains: '2. Domain Map Overview',
    partKnowledge: '3. Engineering Knowledge',
    emptySection: 'No knowledge items in this section.',
    id: 'ID',
    category: 'Category',
    source: 'Source',
    status: 'Status',
    confidence: 'Confidence',
    domain: 'Domain',
    entities: 'Entities',
    sources: 'Source files',
    altLangLabel: '中文对照',
    relatedItems: 'Related knowledge items',
    evidence: 'Verbatim evidence',
    partRelations: '4. Knowledge Relations',
    partFileIndex: '5. File-to-Knowledge Reverse Index',
    fileIndexIntro: 'Sorted by citation count. Maps each cited file back to every knowledge item and line range referencing it.',
    citationsUnit: 'citations',
    partRuns: '6. Agent Analysis Runs',
    runSteps: 'steps',
    runSkills: 'Skills',
    runOutput: 'Final summary',
    partSources: '7. Inspected Source File Excerpts (Deduplicated)',
    sourcesIntro:
      'Verbatim source excerpts read by the analysis agents via read-file, deduplicated and merged into contiguous line ranges to provide deeper implementation context for RAG retrieval.',
    sourcesOmitted: 'Note: {count} lower-priority file(s) were omitted to stay within the export size cap.',
    linesRange: 'lines',
    totalLines: 'total',
    partExtras: '8. Additional Records',
    rejectedTitle: 'Rejected claims',
    rejectedReason: 'Reason',
    snippetsTitle: 'Attached snippets',
    searchTitle: 'Code search hits',
    graphsTitle: 'Graph summaries',
    footer: 'Generated by Elpis Context · Read-only snapshot analysis; every citation was verified against the commit.',
  },
};

const PRINT_CSS = `
@page { size: A4; margin: 16mm 14mm 16mm 14mm; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body {
  margin: 0;
  color: #1a202c;
  font-family: 'Helvetica Neue', Arial, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  font-size: 9.5pt;
  line-height: 1.65;
  background: #fff;
}
.cover {
  min-height: 245mm;
  display: flex;
  flex-direction: column;
  page-break-after: always;
  break-after: page;
}
.kicker { font-size: 9.5pt; color: #4a5568; letter-spacing: 0.04em; margin: 0 0 4mm; }
.cover h1 { margin: 0 0 3mm; font-size: 24pt; line-height: 1.25; border: 0; padding: 0; color: #0f172a; }
.cover .sub { font-size: 11pt; color: #475569; margin: 0 0 6mm; }
.rule { width: 22mm; height: 1mm; background: #2563eb; margin: 0 0 6mm; }
.lede { font-size: 10pt; color: #1e293b; margin: 0 0 3mm; }
.lede-alt { font-size: 9.2pt; color: #475569; margin: 0 0 5mm; }
.meta-block { margin: 4mm 0 6mm; padding: 3mm 4mm; background: #f8fafc; border: 0.25mm solid #cbd5e1; border-radius: 1.5mm; font-size: 8.8pt; line-height: 1.7; }
.meta-block div { margin: 0.5mm 0; }
.meta-block strong { color: #0f172a; }
.note { font-size: 8.6pt; color: #475569; margin: 0 0 6mm; padding-left: 3mm; border-left: 0.8mm solid #94a3b8; }
.toc h2 { font-size: 11pt; margin: 4mm 0 2mm; border: 0; padding: 0; }
.toc ul { margin: 0; padding-left: 5mm; font-size: 9pt; line-height: 1.75; }
.toc ul ul { font-size: 8.5pt; color: #334155; }
.cover-foot { margin-top: auto; padding-top: 6mm; font-size: 8pt; color: #64748b; }

.part { page-break-before: always; break-before: page; }
.section-break { page-break-before: always; break-before: page; }
.section-break.first { page-break-before: auto; break-before: auto; }

h1 { font-size: 16pt; line-height: 1.3; margin: 0 0 4mm; padding-bottom: 2mm; border-bottom: 0.5mm solid #cbd5e1; color: #0f172a; page-break-after: avoid; break-after: avoid; }
h2 { font-size: 12.5pt; line-height: 1.35; margin: 7mm 0 3mm; padding-bottom: 1.2mm; border-bottom: 0.25mm solid #e2e8f0; color: #0f172a; page-break-after: avoid; break-after: avoid; }
h3 { font-size: 10.5pt; line-height: 1.4; margin: 5mm 0 1.5mm; color: #0f172a; page-break-after: avoid; break-after: avoid; }
h4 { font-size: 9pt; line-height: 1.4; margin: 2.5mm 0 1mm; color: #334155; text-transform: uppercase; letter-spacing: 0.03em; page-break-after: avoid; break-after: avoid; }

p { margin: 0 0 2.2mm; }
ul { margin: 0 0 2.5mm; padding-left: 5mm; }
li { margin: 0.6mm 0; }
code { font-family: 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace; font-size: 8.4pt; background: #f1f5f9; padding: 0.2mm 1mm; border-radius: 0.8mm; }

.item { margin: 0 0 5mm; padding-bottom: 4mm; border-bottom: 0.25mm solid #e2e8f0; }
.item:last-child { border-bottom: 0; }
.meta-line { font-size: 8.2pt; color: #475569; margin: 0 0 1.8mm; page-break-after: avoid; break-after: avoid; }
.alt-box { margin: 2mm 0 2.5mm; padding: 2mm 3mm; background: #f8fafc; border-left: 0.7mm solid #cbd5e1; font-size: 8.8pt; color: #334155; }
.alt-box .alt-title { font-weight: 600; color: #1e293b; margin-bottom: 1mm; }
.ev-label { font-family: 'SF Mono', Menlo, Consolas, monospace; font-size: 8pt; color: #334155; margin: 1.5mm 0 0.8mm; page-break-after: avoid; break-after: avoid; }
pre {
  margin: 0 0 2.5mm;
  padding: 2.2mm 3mm;
  background: #f8fafc;
  border: 0.2mm solid #cbd5e1;
  border-radius: 1mm;
  font-family: 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 7.4pt;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-all;
  color: #0f172a;
}
.source-file { margin: 0 0 4.5mm; }
.muted { color: #64748b; font-size: 8.6pt; }
`;

/**
 * Build the complete HTML document for PDF export.
 *
 * @param {object} params
 * @param {object} params.report Raw schema-v2 report (including `translations`).
 * @param {Array<object>} [params.runs] Loaded agent run objects from `fetchRun`.
 * @param {'zh'|'en'} [params.language] Active UI language.
 * @param {(key: string) => string} params.sectionTitle Localized section title lookup.
 */
export function buildKnowledgePdfHtml({ report, runs = [], language, sectionTitle }) {
  const primaryLang = language === 'zh' || language === 'en' ? language : report.language === 'zh' ? 'zh' : 'en';
  const altLang = primaryLang === 'zh' ? 'en' : 'zh';
  const L = LABELS[primaryLang];

  const primaryReport = localizeReport(report, primaryLang).report;
  const altLocalized = report.translations?.[altLang] || report.language === altLang ? localizeReport(report, altLang) : null;
  const altReport = altLocalized && altLocalized.state !== 'missing' ? altLocalized.report : null;
  const model = buildModel(primaryReport);
  const altModel = altReport ? buildModel(altReport) : null;

  const repoFull = primaryReport.repo?.name || 'Repository';
  const repoShort = displayRepoTitle(repoFull);
  const altById = new Map((altReport?.knowledge ?? []).map((item) => [item.id, item]));
  const altRelById = new Map((altReport?.relations ?? []).map((rel) => [rel.id, rel]));

  const citedCounts = new Map();
  const fileIndex = new Map();
  const sectionOfItem = new Map();
  for (const sec of model.sections) {
    for (const item of sec.items) {
      sectionOfItem.set(item.id, sec);
    }
  }
  for (const item of model.knowledge) {
    for (const ev of item.evidence ?? []) {
      if (!ev?.file) continue;
      citedCounts.set(ev.file, (citedCounts.get(ev.file) || 0) + 1);
      let list = fileIndex.get(ev.file);
      if (!list) {
        list = [];
        fileIndex.set(ev.file, list);
      }
      list.push({ item, startLine: ev.startLine, endLine: ev.endLine });
    }
  }

  const extras = extractRunExtras(runs, { citedCounts });
  const domains = Array.isArray(primaryReport.sections?.domainMap?.data?.domains)
    ? primaryReport.sections.domainMap.data.domains
    : [];
  const hasStatic = Boolean(extras.staticFacts || extras.directories.length > 0 || report.technicalRef?.stackClaimIds?.length);
  const hasExtras = Boolean(
    report.rejected?.length || report.snippets?.length || report.graphs?.length || extras.searchHits.length,
  );

  const analysedAt = primaryReport.createdAt ? new Date(primaryReport.createdAt).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '';
  const duration = formatSpan(primaryReport.stats?.durationMs);
  const verifiedCount = primaryReport.stats?.byStatus?.verified ?? model.knowledge.filter((i) => i.status === 'verified').length;
  const inferredCount = primaryReport.stats?.byStatus?.inferred ?? model.knowledge.filter((i) => i.status === 'inferred').length;
  const hasBilingual = Boolean(altReport && (altReport.knowledge?.length ?? 0) > 0);

  // ---- Cover ----
  const tocItems = [];
  if (hasStatic) tocItems.push(`<li>${escapeHtml(L.partStatic)}</li>`);
  if (domains.length > 0) tocItems.push(`<li>${escapeHtml(L.partDomains)} (${domains.length})</li>`);
  const secToc = model.sections
    .filter((sec) => sec.items.length > 0)
    .map((sec) => `<li>${escapeHtml(sec.no)} ${escapeHtml(sectionTitle(sec.key))} (${sec.items.length})</li>`)
    .join('\n');
  tocItems.push(`<li>${escapeHtml(L.partKnowledge)} (${model.knowledge.length})<ul>${secToc}</ul></li>`);
  if (model.links.length > 0) tocItems.push(`<li>${escapeHtml(L.partRelations)} (${model.links.length})</li>`);
  if (fileIndex.size > 0) tocItems.push(`<li>${escapeHtml(L.partFileIndex)} (${fileIndex.size})</li>`);
  if (extras.agentRuns.length > 0) tocItems.push(`<li>${escapeHtml(L.partRuns)} (${extras.agentRuns.length})</li>`);
  if (extras.sourceFiles.length > 0) tocItems.push(`<li>${escapeHtml(L.partSources)} (${extras.sourceFiles.length} ${escapeHtml(L.filesUnit)}, ${extras.totalSourceLines} ${escapeHtml(L.metaSourceLines)})</li>`);
  if (hasExtras) tocItems.push(`<li>${escapeHtml(L.partExtras)}</li>`);

  const metaLines = [
    `<div><strong>${escapeHtml(L.metaRepo)}:</strong> ${escapeHtml(repoFull)}</div>`,
    primaryReport.repo?.url ? `<div><strong>${escapeHtml(L.metaUrl)}:</strong> ${escapeHtml(primaryReport.repo.url)}</div>` : '',
    primaryReport.repo?.commit ? `<div><strong>${escapeHtml(L.metaCommit)}:</strong> <code>${escapeHtml(primaryReport.repo.commit)}</code></div>` : '',
    primaryReport.repo?.branch ? `<div><strong>${escapeHtml(L.metaBranch)}:</strong> ${escapeHtml(primaryReport.repo.branch)}</div>` : '',
    analysedAt ? `<div><strong>${escapeHtml(L.metaAnalysed)}:</strong> ${escapeHtml(analysedAt)}${duration ? ` (${escapeHtml(L.metaDuration)} ${escapeHtml(duration)})` : ''}</div>` : '',
    primaryReport.id ? `<div><strong>${escapeHtml(L.metaAnalysisId)}:</strong> <code>${escapeHtml(primaryReport.id)}</code></div>` : '',
    `<div><strong>${escapeHtml(L.metaLang)}:</strong> ${escapeHtml(primaryLang)} · <strong>${escapeHtml(L.metaBilingual)}:</strong> ${escapeHtml(hasBilingual ? L.metaBilingualYes : L.metaBilingualNo)}</div>`,
    `<div><strong>${escapeHtml(L.metaCounts)}:</strong> ${model.knowledge.length} ${escapeHtml(L.metaItems)} (${verifiedCount} ${escapeHtml(L.metaVerified)}, ${inferredCount} ${escapeHtml(L.metaInferred)}) · ${model.evidenceCount} ${escapeHtml(L.metaEvidence)} · ${model.links.length} ${escapeHtml(L.metaRelations)} · ${fileIndex.size} ${escapeHtml(L.metaCitedFiles)} · ${extras.agentRuns.length} ${escapeHtml(L.metaRuns)} · ${extras.sourceFiles.length} ${escapeHtml(L.metaSourceFiles)} (${extras.totalSourceLines} ${escapeHtml(L.metaSourceLines)})</div>`,
  ]
    .filter(Boolean)
    .join('\n');

  const coverHtml = `
<section class="cover">
  <p class="kicker">${escapeHtml(L.kicker)}</p>
  <h1>${escapeHtml(repoShort)}</h1>
  <p class="sub">${escapeHtml(repoFull)} — ${escapeHtml(L.docSuffix)}</p>
  <div class="rule"></div>
  ${model.lede ? `<p class="lede">${renderInline(model.lede)}</p>` : ''}
  ${altModel?.lede && altModel.lede !== model.lede ? `<p class="lede-alt">${renderInline(altModel.lede)}</p>` : ''}
  <div class="meta-block">${metaLines}</div>
  <p class="note">${escapeHtml(L.coverNote)}</p>
  <div class="toc">
    <h2>${escapeHtml(L.toc)}</h2>
    <ul>${tocItems.join('\n')}</ul>
  </div>
  <p class="cover-foot">${escapeHtml(L.footer)}</p>
</section>`;

  // ---- Part 1: Static facts ----
  let staticHtml = '';
  if (hasStatic) {
    const sf = extras.staticFacts || {};
    const blocks = [];
    if (sf.repository) {
      blocks.push(`<p><strong>${escapeHtml(L.repoTotals)}:</strong> ${escapeHtml(sf.repository.files)} ${escapeHtml(L.filesUnit)}, ${escapeHtml(sf.repository.lines)} ${escapeHtml(L.linesUnit)}</p>`);
    }
    if (Array.isArray(sf.stack) && sf.stack.length > 0) {
      blocks.push(
        `<h2>${escapeHtml(L.stack)}</h2><ul>${sf.stack
          .map((item) => `<li><strong>${escapeHtml(item.name)}</strong>${item.version ? ` (${escapeHtml(item.version)})` : ''}${item.category ? ` — ${escapeHtml(item.category)}` : ''}</li>`)
          .join('')}</ul>`,
      );
    }
    if (Array.isArray(sf.languages) && sf.languages.length > 0) {
      blocks.push(
        `<h2>${escapeHtml(L.languages)}</h2><ul>${sf.languages
          .map((item) => `<li><strong>${escapeHtml(item.name)}</strong>: ${escapeHtml(item.share)} (${escapeHtml(item.files)} ${escapeHtml(L.filesUnit)})</li>`)
          .join('')}</ul>`,
      );
    }
    if (Array.isArray(sf.manifests) && sf.manifests.length > 0) {
      blocks.push(
        `<h2>${escapeHtml(L.manifests)}</h2><ul>${sf.manifests
          .map((m) => `<li><code>${escapeHtml(m.file)}</code> — ${escapeHtml(m.ecosystem)}${m.name ? ` (${escapeHtml(m.name)})` : ''}</li>`)
          .join('')}</ul>`,
      );
    }
    if (sf.imports?.available) {
      if (sf.imports.externalPackages?.length) {
        blocks.push(
          `<h2>${escapeHtml(L.externalPackages)}</h2><ul>${sf.imports.externalPackages
            .map((pkg) => `<li><code>${escapeHtml(pkg.name)}</code> — ${escapeHtml(pkg.importers)} ${escapeHtml(L.importersUnit)}</li>`)
            .join('')}</ul>`,
        );
      }
      if (sf.imports.mostImported?.length) {
        blocks.push(
          `<h2>${escapeHtml(L.mostImported)}</h2><ul>${sf.imports.mostImported
            .map((f) => `<li><code>${escapeHtml(f.file)}</code> — ${escapeHtml(L.importedBy)} ${escapeHtml(f.importedBy)}, ${escapeHtml(L.importsOut)} ${escapeHtml(f.imports)}</li>`)
            .join('')}</ul>`,
        );
      }
      if (sf.imports.between?.length) {
        blocks.push(
          `<h2>${escapeHtml(L.betweenDirs)}</h2><ul>${sf.imports.between
            .map((edge) => `<li><code>${escapeHtml(edge.from)}</code> → <code>${escapeHtml(edge.to)}</code> (${escapeHtml(edge.imports)})</li>`)
            .join('')}</ul>`,
        );
      }
    }
    if (Array.isArray(sf.children) && sf.children.length > 0) {
      blocks.push(
        `<h2>${escapeHtml(L.topTree)}</h2><ul>${sf.children
          .map((c) =>
            c.type === 'directory'
              ? `<li><code>${escapeHtml(c.path)}/</code> (${escapeHtml(c.files)} ${escapeHtml(L.filesUnit)}, ${escapeHtml(c.lines)} ${escapeHtml(L.linesUnit)})</li>`
              : `<li><code>${escapeHtml(c.path)}</code> (${escapeHtml(c.lines)} ${escapeHtml(L.linesUnit)})</li>`,
          )
          .join('')}</ul>`,
      );
    }
    if (extras.directories.length > 0) {
      const dirHtml = extras.directories
        .map(([dirPath, entries]) => {
          const items = entries
            .map((e) =>
              e.type === 'directory'
                ? `${e.name}/`
                : `${e.name}${Number.isFinite(e.lines) ? ` (${e.lines}L)` : ''}`,
            )
            .join(', ');
          return `<li><code>${escapeHtml(dirPath || '.')}</code>: ${escapeHtml(items)}</li>`;
        })
        .join('');
      blocks.push(`<h2>${escapeHtml(L.exploredDirs)}</h2><ul>${dirHtml}</ul>`);
    }
    staticHtml = `<section class="part"><h1>${escapeHtml(L.partStatic)}</h1>${blocks.join('\n')}</section>`;
  }

  // ---- Part 2: Domain Map ----
  let domainsHtml = '';
  if (domains.length > 0) {
    const items = domains
      .map((d) => {
        const linked = d.knowledgeId ? model.byId.get(d.knowledgeId) : null;
        const summary = d.summary && (!linked || d.summary !== linked.description) ? renderParagraphs(d.summary) : '';
        return `<div class="item">
          <h3>[${escapeHtml(repoShort)} | Domain] ${escapeHtml(d.name || d.id)}</h3>
          <p class="meta-line">${escapeHtml(L.id)}: <code>${escapeHtml(d.id)}</code>${d.knowledgeId ? ` · knowledgeId: <code>${escapeHtml(d.knowledgeId)}</code>` : ''}</p>
          ${summary}
        </div>`;
      })
      .join('\n');
    domainsHtml = `<section class="part"><h1>${escapeHtml(L.partDomains)}</h1>${items}</section>`;
  }

  // ---- Part 3: Engineering Knowledge (11 sections) ----
  const incomingById = new Map();
  const outgoingById = new Map();
  for (const rel of primaryReport.relations ?? []) {
    if (!model.byId.has(rel.fromId) || !model.byId.has(rel.toId)) continue;
    if (!outgoingById.has(rel.fromId)) outgoingById.set(rel.fromId, []);
    outgoingById.get(rel.fromId).push(rel);
    if (!incomingById.has(rel.toId)) incomingById.set(rel.toId, []);
    incomingById.get(rel.toId).push(rel);
  }

  let firstRenderedSection = true;
  const sectionsHtml = model.sections
    .filter((sec) => sec.items.length > 0 || sec.reason)
    .map((sec) => {
      const secName = sectionTitle(sec.key);
      const cls = firstRenderedSection ? 'section-break first' : 'section-break';
      firstRenderedSection = false;
      if (sec.items.length === 0) {
        return `<div class="${cls}"><h2>${escapeHtml(sec.no)} ${escapeHtml(secName)} (0)</h2><p class="muted">${escapeHtml(sec.reason || L.emptySection)}</p></div>`;
      }
      const itemsHtml = sec.items
        .map((item) => {
          const alt = altById.get(item.id);
          const metaParts = [
            `${L.id}: ${item.id}`,
            `${L.category}: ${item.category}`,
            `${L.source}: ${item.sourceType}`,
            `${L.status}: ${item.status}`,
            `${L.confidence}: ${Math.round((item.confidence ?? 0) * 100)}%`,
          ];
          if (item.domain) metaParts.push(`${L.domain}: ${item.domain}`);

          const extraMeta = [];
          if (item.entities?.length) {
            extraMeta.push(`<p class="meta-line"><strong>${escapeHtml(L.entities)}:</strong> ${escapeHtml(item.entities.join(', '))}</p>`);
          }
          if (item.sources?.length) {
            extraMeta.push(`<p class="meta-line"><strong>${escapeHtml(L.sources)}:</strong> ${item.sources.map((f) => `<code>${escapeHtml(f)}</code>`).join(', ')}</p>`);
          }

          let altHtml = '';
          if (alt && (alt.title !== item.title || alt.description !== item.description)) {
            altHtml = `<div class="alt-box">
              <div class="alt-title">${escapeHtml(L.altLangLabel)}: ${escapeHtml(alt.title)}</div>
              ${renderParagraphs(alt.description)}
            </div>`;
          }

          const outRels = outgoingById.get(item.id) ?? [];
          const inRels = incomingById.get(item.id) ?? [];
          let relHtml = '';
          if (outRels.length > 0 || inRels.length > 0) {
            const lines = [];
            for (const rel of outRels) {
              const target = model.byId.get(rel.toId);
              const altNote = altRelById.get(rel.id)?.note;
              const note = rel.note ? ` — ${rel.note}${altNote && altNote !== rel.note ? ` (${altNote})` : ''}` : '';
              lines.push(`<li>→ <code>${escapeHtml(rel.type)}</code>: ${escapeHtml(target?.title || rel.toId)} (<code>${escapeHtml(rel.toId)}</code>)${escapeHtml(note)}</li>`);
            }
            for (const rel of inRels) {
              const source = model.byId.get(rel.fromId);
              const altNote = altRelById.get(rel.id)?.note;
              const note = rel.note ? ` — ${rel.note}${altNote && altNote !== rel.note ? ` (${altNote})` : ''}` : '';
              lines.push(`<li>← <code>${escapeHtml(rel.type)}</code>: ${escapeHtml(source?.title || rel.fromId)} (<code>${escapeHtml(rel.fromId)}</code>)${escapeHtml(note)}</li>`);
            }
            relHtml = `<h4>${escapeHtml(L.relatedItems)}</h4><ul>${lines.join('')}</ul>`;
          }

          let evHtml = '';
          if (item.evidence?.length) {
            const evBlocks = item.evidence
              .map((ev) => {
                const loc = `${ev.file}${formatLines(ev.startLine, ev.endLine)}`;
                const snippet = typeof ev.snippet === 'string' && ev.snippet.trim() !== ''
                  ? `<pre>${escapeHtml(ev.snippet.replace(/\r\n/g, '\n'))}</pre>`
                  : '';
                return `<div class="ev-label">${escapeHtml(loc)}${ev.sourceType ? ` (${escapeHtml(ev.sourceType)})` : ''}</div>${snippet}`;
              })
              .join('');
            evHtml = `<h4>${escapeHtml(L.evidence)}</h4>${evBlocks}`;
          }

          return `<article class="item">
            <h3>[${escapeHtml(repoShort)} | ${escapeHtml(sec.no)} ${escapeHtml(secName)}] ${escapeHtml(item.title)}</h3>
            <p class="meta-line">${escapeHtml(metaParts.join(' | '))}</p>
            ${extraMeta.join('')}
            ${renderParagraphs(item.description)}
            ${altHtml}
            ${relHtml}
            ${evHtml}
          </article>`;
        })
        .join('\n');

      return `<div class="${cls}"><h2>${escapeHtml(sec.no)} ${escapeHtml(secName)} (${sec.items.length})</h2>${itemsHtml}</div>`;
    })
    .join('\n');

  const knowledgeHtml = `<section class="part"><h1>${escapeHtml(L.partKnowledge)}</h1>${sectionsHtml}</section>`;

  // ---- Part 4: Full Relations ----
  let relationsHtml = '';
  const validRels = (primaryReport.relations ?? []).filter((r) => model.byId.has(r.fromId) && model.byId.has(r.toId));
  if (validRels.length > 0) {
    const grouped = new Map();
    for (const rel of validRels) {
      const key = rel.type || 'related_to';
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(rel);
    }
    const groupsHtml = [...grouped.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .map(([type, rels]) => {
        const rows = rels
          .map((rel) => {
            const from = model.byId.get(rel.fromId);
            const to = model.byId.get(rel.toId);
            const altNote = altRelById.get(rel.id)?.note;
            const note = rel.note ? `: ${rel.note}${altNote && altNote !== rel.note ? ` (${altNote})` : ''}` : '';
            return `<li>${escapeHtml(from?.title || rel.fromId)} (<code>${escapeHtml(rel.fromId)}</code>) → ${escapeHtml(to?.title || rel.toId)} (<code>${escapeHtml(rel.toId)}</code>)${escapeHtml(note)}</li>`;
          })
          .join('');
        return `<h2><code>${escapeHtml(type)}</code> (${rels.length})</h2><ul>${rows}</ul>`;
      })
      .join('\n');
    relationsHtml = `<section class="part"><h1>${escapeHtml(L.partRelations)} (${validRels.length})</h1>${groupsHtml}</section>`;
  }

  // ---- Part 5: File-to-Knowledge Reverse Index ----
  let fileIndexHtml = '';
  if (fileIndex.size > 0) {
    const entries = [...fileIndex.entries()]
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([filePath, refs]) => {
        const rows = refs
          .map(({ item, startLine, endLine }) => {
            const sec = sectionOfItem.get(item.id);
            const secTag = sec ? `${sec.no} ${sectionTitle(sec.key)}` : item.category;
            return `<li><code>${escapeHtml(filePath)}${escapeHtml(formatLines(startLine, endLine))}</code> — [${escapeHtml(secTag)}] ${escapeHtml(item.title)} (<code>${escapeHtml(item.id)}</code>)</li>`;
          })
          .join('');
        return `<h3><code>${escapeHtml(filePath)}</code> (${refs.length} ${escapeHtml(L.citationsUnit)})</h3><ul>${rows}</ul>`;
      })
      .join('\n');
    fileIndexHtml = `<section class="part"><h1>${escapeHtml(L.partFileIndex)}</h1><p class="muted">${escapeHtml(L.fileIndexIntro)}</p>${entries}</section>`;
  }

  // ---- Part 6: Agent Runs ----
  let runsHtml = '';
  if (extras.agentRuns.length > 0) {
    const rows = extras.agentRuns
      .map((run) => {
        const skillText = Object.entries(run.skills)
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `${k}×${v}`)
          .join(', ');
        return `<div class="item">
          <h3>${escapeHtml(run.agentName)} (<code>${escapeHtml(run.runId)}</code>)</h3>
          <p class="meta-line">${escapeHtml(run.steps)} ${escapeHtml(L.runSteps)}${skillText ? ` | ${escapeHtml(L.runSkills)}: ${escapeHtml(skillText)}` : ''}</p>
          ${run.output ? `<p><strong>${escapeHtml(L.runOutput)}:</strong> ${renderInline(run.output)}</p>` : ''}
        </div>`;
      })
      .join('\n');
    runsHtml = `<section class="part"><h1>${escapeHtml(L.partRuns)}</h1>${rows}</section>`;
  }

  // ---- Part 7: Inspected Source File Excerpts ----
  let sourcesHtml = '';
  if (extras.sourceFiles.length > 0) {
    const omitNote = extras.omittedFiles > 0
      ? `<p class="muted">${escapeHtml(L.sourcesOmitted.replace('{count}', String(extras.omittedFiles)))}</p>`
      : '';
    const filesHtml = extras.sourceFiles
      .map((file) => {
        const rangeLabels = file.ranges
          .map((r) => (r.startLine === r.endLine ? `${r.startLine}` : `${r.startLine}-${r.endLine}`))
          .join(', ');
        const totalTag = file.totalLines ? ` / ${L.totalLines} ${file.totalLines} ${L.linesRange}` : '';
        const blocks = file.ranges
          .map((r) => {
            const header = file.ranges.length > 1
              ? `<div class="ev-label">${escapeHtml(file.path)}${escapeHtml(formatLines(r.startLine, r.endLine))}</div>`
              : '';
            return `${header}<pre>${escapeHtml(r.text)}</pre>`;
          })
          .join('');
        return `<div class="source-file">
          <h3>[${escapeHtml(repoShort)} | Source] <code>${escapeHtml(file.path)}</code> (${escapeHtml(L.linesRange)} ${escapeHtml(rangeLabels)}${escapeHtml(totalTag)})</h3>
          ${blocks}
        </div>`;
      })
      .join('\n');
    sourcesHtml = `<section class="part"><h1>${escapeHtml(L.partSources)}</h1><p class="muted">${escapeHtml(L.sourcesIntro)}</p>${omitNote}${filesHtml}</section>`;
  }

  // ---- Part 8: Additional Records ----
  let extrasHtml = '';
  if (hasExtras) {
    const parts = [];
    if (report.rejected?.length) {
      const items = report.rejected
        .map((item) => `<li><strong>${escapeHtml(item.title || item.id || 'claim')}</strong> — ${escapeHtml(L.rejectedReason)}: ${escapeHtml(item.reason || '')}${item.description ? ` (${escapeHtml(item.description)})` : ''}</li>`)
        .join('');
      parts.push(`<h2>${escapeHtml(L.rejectedTitle)} (${report.rejected.length})</h2><ul>${items}</ul>`);
    }
    if (report.snippets?.length) {
      const items = report.snippets
        .map((sn) => `<div class="ev-label">${escapeHtml(sn.file || sn.id || '')}${escapeHtml(formatLines(sn.startLine, sn.endLine))}</div><pre>${escapeHtml(sn.content || sn.snippet || '')}</pre>`)
        .join('');
      parts.push(`<h2>${escapeHtml(L.snippetsTitle)} (${report.snippets.length})</h2>${items}`);
    }
    if (extras.searchHits.length) {
      const items = extras.searchHits
        .map((hit) => {
          const lines = hit.matches
            .map((m) => `<code>${escapeHtml(m.file || '')}${m.line ? `:${escapeHtml(m.line)}` : ''}</code> ${escapeHtml(String(m.text || m.preview || '').trim())}`)
            .join('<br>');
          return `<li><strong><code>${escapeHtml(hit.query)}</code></strong> (${escapeHtml(hit.total)})<br>${lines}</li>`;
        })
        .join('');
      parts.push(`<h2>${escapeHtml(L.searchTitle)}</h2><ul>${items}</ul>`);
    }
    if (report.graphs?.length) {
      const items = report.graphs
        .map((g) => `<li><strong>${escapeHtml(g.title || g.id || g.kind || 'graph')}</strong> — nodes: ${escapeHtml(g.nodes?.length ?? 0)}, edges: ${escapeHtml(g.edges?.length ?? 0)}</li>`)
        .join('');
      parts.push(`<h2>${escapeHtml(L.graphsTitle)} (${report.graphs.length})</h2><ul>${items}</ul>`);
    }
    extrasHtml = `<section class="part"><h1>${escapeHtml(L.partExtras)}</h1>${parts.join('\n')}</section>`;
  }

  const docTitle = `${repoFull} — ${L.docSuffix}`;
  return `<!DOCTYPE html>
<html lang="${primaryLang === 'zh' ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(docTitle)}</title>
<style>${PRINT_CSS}</style>
</head>
<body>
${coverHtml}
${staticHtml}
${domainsHtml}
${knowledgeHtml}
${relationsHtml}
${fileIndexHtml}
${runsHtml}
${sourcesHtml}
${extrasHtml}
</body>
</html>`;
}

/**
 * Print an HTML document to PDF via a hidden iframe so the user can save a
 * selectable, CJK-safe PDF without leaving the page or loading font bundles.
 */
export function printHtmlAsPdf(html, suggestedTitle) {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument;
  if (!win || !doc) {
    iframe.remove();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const previousTitle = document.title;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.title = previousTitle;
    win.removeEventListener('afterprint', cleanup);
    window.removeEventListener('afterprint', cleanup);
    setTimeout(() => iframe.remove(), 200);
  };

  win.addEventListener('afterprint', cleanup);
  window.addEventListener('afterprint', cleanup);
  // Fallback in case a browser does not fire `afterprint`.
  setTimeout(cleanup, 60_000);

  const trigger = () => {
    if (suggestedTitle) {
      document.title = suggestedTitle;
      doc.title = suggestedTitle;
    }
    win.focus();
    win.print();
  };

  if (doc.fonts?.ready) {
    doc.fonts.ready.then(() => setTimeout(trigger, 60)).catch(() => setTimeout(trigger, 60));
  } else {
    setTimeout(trigger, 120);
  }
}
