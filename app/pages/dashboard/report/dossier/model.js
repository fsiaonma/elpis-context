// What the dossier shows, derived from a report (schema v2). Nothing here
// talks to a server: the same code runs in the dashboard and in an exported page.

import { sourceUrl } from '../source-link.js';

export const SECTIONS = [
  { key: 'overview', no: '01', color: '#e9b872' },
  { key: 'domainMap', no: '02', color: '#6fb6ff' },
  { key: 'modules', no: '03', color: '#7fd1c1' },
  { key: 'rules', no: '04', color: '#f0806a' },
  { key: 'scenarios', no: '05', color: '#c79bf2' },
  { key: 'dataApi', no: '06', color: '#8fd16f' },
  { key: 'decisions', no: '07', color: '#f2a0c4' },
  { key: 'conventions', no: '08', color: '#b9b2a4' },
  { key: 'evolution', no: '09', color: '#d9c36a' },
  { key: 'onboarding', no: '10', color: '#9db4ff' },
  { key: 'gaps', no: '11', color: '#ff6b6b' },
];

export const SOURCE_COLORS = { documented: '#7fd1a0', static: '#5fc9e8', inferred: '#9db4ff' };
export const STATUS_COLORS = {
  verified: '#7fd1a0',
  inferred: '#9db4ff',
  needs_review: '#f2c14e',
  stale: '#8a8680',
  contradicted: '#ff6b6b',
};
export const STATUS_ORDER = ['verified', 'inferred', 'needs_review', 'stale', 'contradicted'];

/** Title on the hero and in the gallery; `owner/repo` stays in links and metadata. */
const REPO_DISPLAY_TITLES = { 'vuejs/core': 'Vue' };

export function displayRepoTitle(fullName) {
  if (!fullName) return '';
  if (REPO_DISPLAY_TITLES[fullName]) return REPO_DISPLAY_TITLES[fullName];
  const slash = fullName.lastIndexOf('/');
  return slash === -1 ? fullName : fullName.slice(slash + 1);
}

const FILE_COLORS = ['#e9b872', '#6fb6ff', '#7fd1c1', '#c79bf2', '#f0806a', '#8fd16f', '#f2a0c4', '#9db4ff', '#d9c36a', '#b9b2a4'];

/**
 * The report with its texts in `language`, when it has them. Evidence, ids and names of code stay as written.
 * `state` says what the reader gets: `native` (written in that language), `translated`, `partial` or `missing`.
 */
export function localizeReport(report, language) {
  if (!report || report.language === language) {
    return { report, state: 'native' };
  }
  const translation = report.translations?.[language];
  const knowledge = Array.isArray(report.knowledge) ? report.knowledge : [];
  if (!translation) {
    return { report, state: 'missing' };
  }
  let missing = 0;
  const localized = {
    ...report,
    knowledge: knowledge.map((item) => {
      const text = translation.knowledge?.[item.id];
      if (!text) missing += 1;
      const domain = item.domain ? translation.domains?.[item.domain] ?? item.domain : item.domain;
      return text ? { ...item, title: text.title || item.title, description: text.description, domain } : { ...item, domain };
    }),
    relations: (report.relations ?? []).map((relation) =>
      translation.relations?.[relation.id] ? { ...relation, note: translation.relations[relation.id] } : relation,
    ),
  };
  return { report: localized, state: missing === 0 ? 'translated' : missing === knowledge.length ? 'missing' : 'partial' };
}

/** Everything the page draws, computed once per report. */
export function buildModel(report) {
  // A title is shown as plain text: the marks around names of code are dropped.
  const knowledge = (Array.isArray(report?.knowledge) ? report.knowledge : []).map((item) =>
    String(item.title ?? '').includes('`') ? { ...item, title: item.title.replaceAll('`', '') } : item,
  );
  const relations = Array.isArray(report?.relations) ? report.relations : [];
  const byId = new Map(knowledge.map((item) => [item.id, item]));

  const sectionOf = new Map();
  const sections = SECTIONS.map((meta) => {
    const section = report?.sections?.[meta.key] ?? {};
    const items = (section.knowledgeIds ?? []).map((id) => byId.get(id)).filter(Boolean);
    for (const item of items) {
      if (!sectionOf.has(item.id)) {
        sectionOf.set(item.id, meta);
      }
    }
    return { ...meta, status: section.status, reason: section.reason, items };
  });

  // Relations that connect two items of this report, seen from both ends.
  const links = relations.filter((relation) => byId.has(relation.fromId) && byId.has(relation.toId));
  const relationsOf = new Map();
  const push = (id, entry) => {
    if (!relationsOf.has(id)) {
      relationsOf.set(id, []);
    }
    relationsOf.get(id).push(entry);
  };
  for (const relation of links) {
    push(relation.fromId, { dir: 'out', type: relation.type, other: byId.get(relation.toId), note: relation.note });
    push(relation.toId, { dir: 'in', type: relation.type, other: byId.get(relation.fromId), note: relation.note });
  }

  const files = new Map();
  let evidenceCount = 0;
  for (const item of knowledge) {
    for (const evidence of item.evidence ?? []) {
      evidenceCount += 1;
      files.set(evidence.file, (files.get(evidence.file) ?? 0) + 1);
    }
  }

  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, 0]));
  for (const item of knowledge) {
    if (item.status in byStatus) {
      byStatus[item.status] += 1;
    }
  }

  const terms = new Map();
  for (const item of knowledge) {
    for (const entity of item.entities ?? []) {
      const key = String(entity).trim();
      if (key === '') continue;
      const entry = terms.get(key) ?? { text: key, count: 0, color: sectionOf.get(item.id)?.color ?? '#b9b2a4' };
      entry.count += 1;
      terms.set(key, entry);
    }
  }

  return {
    knowledge,
    byId,
    sections,
    sectionOf,
    links,
    relationsOf,
    files,
    evidenceCount,
    byStatus,
    verifiedShare: knowledge.length > 0 ? byStatus.verified / knowledge.length : 0,
    terms: [...terms.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text)).slice(0, 48),
    lede: ledeOf(sections[0].items[0] ?? knowledge[0]),
  };
}

/** The opening of a text: a sentence or two, as the report has it. */
export function opening(value, max = 300) {
  // Shown as plain text: the marks around names of code are dropped.
  const text = String(value || '').replaceAll('`', '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('。'), cut.lastIndexOf('; '), cut.lastIndexOf('；'));
  if (stop > max * 0.4) return cut.slice(0, stop + 1);
  const space = cut.lastIndexOf(' ');
  return `${space > max * 0.4 ? cut.slice(0, space) : cut}…`;
}

function ledeOf(item) {
  return item ? opening(item.description, 300) : '';
}

// ---- charts ---------------------------------------------------------------

const TOOLTIP = {
  backgroundColor: '#16181c',
  borderColor: 'rgba(236,232,225,0.14)',
  borderWidth: 1,
  padding: [8, 12],
  textStyle: { color: '#ece8e1', fontSize: 12 },
  extraCssText: 'box-shadow:0 12px 32px rgba(0,0,0,.5);border-radius:8px;',
};

/** Source type → section → domain. Null when there is nothing to draw. */
export function flowOption(model, label) {
  if (model.knowledge.length === 0) return null;
  const nodes = new Map();
  const links = new Map();
  const node = (id, name, color, depth) => {
    if (!nodes.has(id)) {
      nodes.set(id, { name: id, label: name, depth, itemStyle: { color, borderWidth: 0 } });
    }
  };
  const link = (source, target) => {
    const key = `${source}\u0000${target}`;
    links.set(key, { source, target, value: (links.get(key)?.value ?? 0) + 1 });
  };
  for (const item of model.knowledge) {
    const section = model.sectionOf.get(item.id);
    if (!section) continue;
    const source = `s:${item.sourceType}`;
    const middle = `c:${section.key}`;
    const domain = `d:${item.domain || ''}`;
    node(source, label.source(item.sourceType), SOURCE_COLORS[item.sourceType] ?? '#b9b2a4', 0);
    node(middle, label.section(section.key), section.color, 1);
    node(domain, item.domain || label.general, item.domain ? '#d8d3ca' : '#6f6c66', 2);
    link(source, middle);
    link(middle, domain);
  }
  return {
    tooltip: {
      ...TOOLTIP,
      trigger: 'item',
      formatter: (params) =>
        params.dataType === 'edge'
          ? `${nodes.get(params.data.source).label} → ${nodes.get(params.data.target).label}&nbsp;&nbsp;<b>${params.data.value}</b>`
          : `${params.data.label}&nbsp;&nbsp;<b>${params.value}</b>`,
    },
    series: [
      {
        type: 'sankey',
        left: 4,
        right: 130,
        top: 12,
        bottom: 12,
        nodeWidth: 10,
        nodeGap: 14,
        draggable: false,
        emphasis: { focus: 'adjacency' },
        lineStyle: { color: 'gradient', opacity: 0.28, curveness: 0.55 },
        label: {
          color: '#cfcac1',
          fontSize: 12,
          formatter: (params) => `${params.data.label}  {n|${params.value}}`,
          rich: { n: { color: '#7d7a74', fontSize: 11 } },
        },
        data: [...nodes.values()],
        links: [...links.values()],
      },
    ],
  };
}

/** Top-level directory → file, sized by citations. Null when nothing is cited. */
export function filesOption(model) {
  if (model.files.size === 0) return null;
  const groups = new Map();
  for (const [file, count] of model.files) {
    const slash = file.indexOf('/');
    const top = slash === -1 ? '/' : file.slice(0, slash);
    const rest = slash === -1 ? file : file.slice(slash + 1);
    if (!groups.has(top)) groups.set(top, []);
    groups.get(top).push({ name: rest, path: file, value: count });
  }
  const data = [...groups.entries()]
    .map(([name, children]) => ({ name, children, total: children.reduce((sum, child) => sum + child.value, 0) }))
    .sort((a, b) => b.total - a.total)
    .map((group, index) => {
      const color = FILE_COLORS[index % FILE_COLORS.length];
      return {
        name: group.name,
        itemStyle: { color },
        children: group.children
          .sort((a, b) => b.value - a.value)
          .map((child) => ({ ...child, itemStyle: { color, opacity: 0.55 } })),
      };
    });
  return {
    tooltip: {
      ...TOOLTIP,
      formatter: (params) => `${params.data.path || params.name}&nbsp;&nbsp;<b>${params.value}</b>`,
    },
    series: [
      {
        type: 'sunburst',
        radius: ['18%', '92%'],
        sort: undefined,
        nodeClick: false,
        itemStyle: { borderColor: '#0d0e11', borderWidth: 2, borderRadius: 4 },
        emphasis: { focus: 'ancestor' },
        levels: [
          {},
          { r0: '18%', r: '50%', label: { rotate: 'tangential', color: '#0d0e11', fontSize: 11, fontWeight: 600, minAngle: 14 } },
          {
            r0: '52%',
            r: '92%',
            label: { color: '#ece8e1', fontSize: 10, minAngle: 9, overflow: 'truncate', width: 82 },
          },
        ],
        data,
      },
    ],
  };
}

// ---- search and Context Pack ----------------------------------------------

function haystack(item) {
  return [item.title, item.description, item.domain, item.category, ...(item.entities ?? []), ...(item.sources ?? [])]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
}

/** Ids of the items in which every word of `query` occurs. Null when the query is empty. */
export function filterIds(model, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const ids = new Set();
  for (const item of model.knowledge) {
    const text = haystack(item);
    if (words.every((word) => text.includes(word))) {
      ids.add(item.id);
    }
  }
  return ids;
}

const STOP = new Set(['the', 'and', 'for', 'that', 'with', 'this', 'from', 'into', 'how', 'what', 'new', 'add', 'use', 'are', 'can']);

/** Words of a task: Latin words, and pairs of characters for Chinese, which has no spaces. */
export function tokenize(text) {
  const lower = String(text || '').toLowerCase();
  const tokens = new Set();
  for (const match of lower.matchAll(/[a-z0-9_@$][a-z0-9_@$./-]+/g)) {
    if (!STOP.has(match[0])) tokens.add(match[0]);
  }
  for (const match of lower.matchAll(/[\u3400-\u9fff]+/g)) {
    const run = match[0];
    if (run.length === 1) tokens.add(run);
    for (let index = 0; index < run.length - 1; index += 1) {
      tokens.add(run.slice(index, index + 2));
    }
  }
  return [...tokens];
}

/** The items that bear on a task, best first, each with the items it is related to. */
export function contextPack(model, task, limit = 8) {
  const tokens = tokenize(task);
  if (tokens.length === 0) return [];
  const scored = [];
  for (const item of model.knowledge) {
    const title = String(item.title || '').toLowerCase();
    const names = [item.domain, ...(item.entities ?? [])].filter(Boolean).join('\n').toLowerCase();
    const body = String(item.description || '').toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (title.includes(token)) score += 3;
      if (names.includes(token)) score += 2;
      if (body.includes(token)) score += 1;
    }
    if (score > 0) {
      scored.push({ item, score: score * (0.6 + 0.4 * (item.confidence ?? 0.5)) });
    }
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((entry) => entry.item);
}

function evidenceLine(report, evidence) {
  const lines = evidence.startLine ? `:${evidence.startLine}${evidence.endLine && evidence.endLine !== evidence.startLine ? `-${evidence.endLine}` : ''}` : '';
  const url = sourceUrl(report.repo, evidence.file, evidence.startLine, evidence.endLine);
  return url ? `- [\`${evidence.file}${lines}\`](${url})` : `- \`${evidence.file}${lines}\``;
}

function itemMarkdown(report, item, level) {
  const out = [`${'#'.repeat(level)} ${item.title}`, ''];
  out.push(`*${item.category} · ${item.sourceType} · ${item.status} · confidence ${Math.round((item.confidence ?? 0) * 100)}%${item.domain ? ` · ${item.domain}` : ''}*`, '');
  out.push(item.description, '');
  if (item.evidence?.length) {
    out.push('Evidence:', ...item.evidence.map((evidence) => evidenceLine(report, evidence)), '');
  }
  return out;
}

/** A Context Pack as Markdown: the task, then each selected item with its evidence. */
export function packMarkdown(report, task, items) {
  const out = [`# Context Pack — ${report.repo?.name ?? ''}`, '', `**Task:** ${task.trim()}`, ''];
  if (report.repo?.commit) out.push(`Commit \`${report.repo.commit}\``, '');
  for (const item of items) out.push(...itemMarkdown(report, item, 2));
  return out.join('\n');
}

/** The whole report as Markdown, section by section. */
export function reportMarkdown(report, model, sectionTitle) {
  const out = [`# ${report.repo?.name ?? 'Report'} — engineering knowledge`, ''];
  if (report.repo?.url) out.push(`Repository: ${report.repo.url}`);
  if (report.repo?.commit) out.push(`Commit: \`${report.repo.commit}\``);
  out.push(`Knowledge items: ${model.knowledge.length} · evidence citations: ${model.evidenceCount} · relations: ${model.links.length}`, '');
  for (const section of model.sections) {
    out.push(`## ${section.no} ${sectionTitle(section.key)}`, '');
    if (section.items.length === 0) {
      out.push(`_${section.reason || 'No knowledge in this section.'}_`, '');
      continue;
    }
    for (const item of section.items) out.push(...itemMarkdown(report, item, 3));
  }
  return out.join('\n');
}

export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function fileSlug(name) {
  return String(name || 'report').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'report';
}

export function formatSpan(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
