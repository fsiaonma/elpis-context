const test = require('node:test');
const assert = require('node:assert/strict');
const { promises: fs } = require('fs');
const path = require('path');
const { openSnapshot } = require('../dist-test/repo/snapshot-reader');
const { createSnapshot } = require('../dist-test/repo/snapshot');
const { extractConventionHints } = require('../dist-test/analyzers/conventions');
const { assignKnowledgeToSections } = require('../dist-test/knowledge/assemble-sections');
const { createContextReport } = require('../dist-test/context/report');

const FIXTURE = path.resolve(__dirname, '../fixtures/ecommerce-shop');

test('ecommerce fixture conventions', async () => {
  const dest = path.join(FIXTURE, '.snapshot-test');
  await fs.rm(dest, { recursive: true, force: true });
  await createSnapshot(
    { kind: 'local', path: FIXTURE },
    { destDir: dest, limits: { maxFiles: 5000, maxFileBytes: 1_000_000, maxTotalBytes: 20_000_000 } },
  );
  const snapshot = await openSnapshot(dest);
  const items = await extractConventionHints(snapshot, 'test-analysis');
  assert.ok(items.some((i) => i.evidence[0]?.file.includes('README.md')));
  const report = createContextReport({
    id: 'test',
    createdAt: new Date().toISOString(),
    language: 'en',
    repo: { name: 'minishop', source: 'local', path: FIXTURE },
  });
  report.knowledge.push(...items);
  assignKnowledgeToSections(report);
  assert.equal(report.sections.conventions.status, 'ready');
  await fs.rm(dest, { recursive: true, force: true });
});