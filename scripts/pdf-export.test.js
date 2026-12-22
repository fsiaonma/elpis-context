const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const pdfModuleUrl = pathToFileURL(path.resolve(__dirname, '../app/pages/dashboard/report/dossier/pdf.js')).href;

test('extractRunExtras deduplicates overlapping read-file ranges and merges static facts', async () => {
  const { extractRunExtras } = await import(pdfModuleUrl);
  const runs = [
    {
      runId: 'run-1',
      agentName: 'domain-analyzer',
      output: 'Done scanning domains.',
      steps: [
        {
          type: 'skill',
          name: 'static-facts',
          result: {
            path: '',
            repository: { name: 'acme/demo', files: 10, lines: 500 },
            languages: [{ name: 'TypeScript', share: '100%', files: 10 }],
            stack: [{ name: 'Node.js', category: 'runtime', version: '22' }],
            children: [{ path: 'src', type: 'directory', files: 8, lines: 450 }],
          },
        },
        {
          type: 'skill',
          name: 'read-file',
          result: { path: 'src/a.ts', startLine: 1, endLine: 3, totalLines: 10, content: '1| const a = 1;\n2| const b = 2;\n3| const c = 3;' },
        },
      ],
    },
    {
      runId: 'run-2',
      agentName: 'rule-analyzer',
      output: 'Done scanning rules.',
      steps: [
        {
          type: 'skill',
          name: 'read-file',
          result: { path: 'src/a.ts', startLine: 2, endLine: 4, totalLines: 10, content: '2| const b = 2;\n3| const c = 3;\n4| export { a, b, c };' },
        },
        {
          type: 'skill',
          name: 'read-file',
          result: { path: 'src/a.ts', startLine: 9, endLine: 10, totalLines: 10, content: '9| // end\n10| export default a;' },
        },
        {
          type: 'skill',
          name: 'list-dir',
          result: { path: 'src', entries: [{ name: 'a.ts', type: 'file', lines: 10 }] },
        },
      ],
    },
  ];

  const extras = extractRunExtras(runs);
  assert.equal(extras.staticFacts.repository.files, 10);
  assert.equal(extras.agentRuns.length, 2);
  assert.equal(extras.directories.length, 1);
  assert.equal(extras.sourceFiles.length, 1);
  assert.equal(extras.sourceFiles[0].lineCount, 6);
  assert.equal(extras.sourceFiles[0].ranges.length, 2);
  assert.equal(extras.sourceFiles[0].ranges[0].startLine, 1);
  assert.equal(extras.sourceFiles[0].ranges[0].endLine, 4);
  assert.equal(extras.sourceFiles[0].ranges[1].startLine, 9);
  assert.equal(extras.sourceFiles[0].ranges[1].endLine, 10);
});

test('buildKnowledgePdfHtml includes evidence snippets, bilingual text, relations, index, and escapes HTML', async () => {
  const { buildKnowledgePdfHtml, collectRunIds } = await import(pdfModuleUrl);
  const report = {
    schemaVersion: 2,
    id: '20261218-000000-abcdef',
    language: 'zh',
    createdAt: '2026-12-18T00:00:00.000Z',
    repo: { name: 'acme/demo', url: 'https://github.com/acme/demo', commit: '1234567890', branch: 'main' },
    stats: { byStatus: { verified: 1, inferred: 0 }, durationMs: 12000 },
    sections: {
      overview: { status: 'ready', knowledgeIds: ['k1'], relationIds: [], graphIds: [] },
      domainMap: { status: 'ready', knowledgeIds: ['k2'], relationIds: [], graphIds: [], data: { domains: [{ id: 'd1', name: 'Core', summary: 'Core domain', knowledgeId: 'k2' }] } },
      modules: { status: 'empty', knowledgeIds: [], relationIds: [], graphIds: [] },
      rules: { status: 'empty', knowledgeIds: [], relationIds: [], graphIds: [] },
      scenarios: { status: 'empty', knowledgeIds: [], relationIds: [], graphIds: [] },
      dataApi: { status: 'empty', knowledgeIds: [], relationIds: [], graphIds: [] },
      decisions: { status: 'empty', knowledgeIds: [], relationIds: [], graphIds: [] },
      conventions: { status: 'empty', knowledgeIds: [], relationIds: [], graphIds: [] },
      evolution: { status: 'empty', knowledgeIds: [], relationIds: [], graphIds: [] },
      onboarding: { status: 'empty', knowledgeIds: [], relationIds: [], graphIds: [] },
      gaps: { status: 'empty', knowledgeIds: [], relationIds: [], graphIds: [] },
    },
    knowledge: [
      {
        id: 'k1',
        title: '项目概览 <script>alert(1)</script>',
        category: 'overview',
        description: '这是 `demo` 项目的介绍。',
        sourceType: 'documented',
        status: 'verified',
        confidence: 0.95,
        entities: ['DemoApp'],
        sources: ['README.md'],
        runId: 'run-1',
        evidence: [{ file: 'README.md', startLine: 1, endLine: 2, snippet: '# Demo\nHello <world>', sourceType: 'documented' }],
      },
      {
        id: 'k2',
        title: '核心领域',
        category: 'domain',
        description: '核心业务逻辑。',
        sourceType: 'documented',
        status: 'verified',
        confidence: 0.9,
        runId: 'run-1',
        evidence: [],
      },
    ],
    relations: [{ id: 'r1', type: 'depends_on', fromId: 'k1', toId: 'k2', note: '依赖核心' }],
    translations: {
      en: {
        knowledge: {
          k1: { title: 'Project Overview', description: 'Intro to demo.' },
        },
        relations: {
          r1: 'Depends on core',
        },
      },
    },
  };

  assert.deepEqual(collectRunIds(report), ['run-1']);
  const html = buildKnowledgePdfHtml({
    report,
    runs: [],
    language: 'zh',
    sectionTitle: (k) => k,
  });

  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('Hello &lt;world&gt;'));
  assert.ok(html.includes('Project Overview'));
  assert.ok(html.includes('Intro to demo.'));
  assert.ok(html.includes('Depends on core'));
  assert.ok(html.includes('README.md'));
  assert.ok(html.includes('depends_on'));
});

test('buildKnowledgePdfHtml renders exported ai-radar gallery report with runs', async () => {
  const dir = path.resolve(__dirname, '../docs/gallery/r/fsiaonma-ai-radar');
  if (!fs.existsSync(path.join(dir, 'report.json'))) return;
  const { buildKnowledgePdfHtml, collectRunIds } = await import(pdfModuleUrl);
  const report = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8'));
  const runs = collectRunIds(report)
    .map((id) => path.join(dir, 'runs', `${id}.json`))
    .filter((f) => fs.existsSync(f))
    .map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));

  const html = buildKnowledgePdfHtml({
    report,
    runs,
    language: 'zh',
    sectionTitle: (k) => k,
  });
  assert.ok(html.length > 150_000, `expected rich HTML, got ${html.length} chars`);
  assert.ok(html.includes('fsiaonma/ai-radar'));
  assert.ok(html.includes('73 条知识'));
  assert.ok(html.includes('28 个文件') || html.includes('28 个源码文件片段'));
});
