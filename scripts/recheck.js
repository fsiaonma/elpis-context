#!/usr/bin/env node
/**
 * `npm run recheck -- <analysisId> [<analysisId> ...]`: check a finished
 * report again with the evidence rules of this version.
 *
 * For reports written before a rule was tightened. Every item is checked
 * against the snapshot the analysis read. An item that no longer passes is
 * taken out of the report and listed under `rejected` with the reason; its
 * relations and translations go with it. Nothing else is changed, and no
 * model is called. Run `npm run build:modules` first.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const { validateKnowledgeBatch } = require(path.join(ROOT, 'dist/knowledge/validate-knowledge.js'));
const { assignKnowledgeToSections, recomputeStats } = require(path.join(ROOT, 'dist/knowledge/assemble-sections.js'));
const { openSnapshot } = require(path.join(ROOT, 'dist/repo/snapshot-reader.js'));

const ids = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
if (ids.length === 0) {
  console.error('Usage: npm run recheck -- <analysisId> [<analysisId> ...]');
  process.exit(1);
}

(async () => {
  const dataDir = path.resolve(ROOT, require(path.join(ROOT, 'config/config.default.js')).context.dataDir);
  for (const id of ids) {
    const file = path.join(dataDir, 'analyses', id, 'report.json');
    const snapshotDir = path.join(dataDir, 'repos', id);
    if (!fs.existsSync(file) || !fs.existsSync(snapshotDir)) {
      console.log(`${id}: the report or its snapshot was not found.`);
      process.exitCode = 1;
      continue;
    }
    const report = JSON.parse(fs.readFileSync(file, 'utf8'));
    const snapshot = await openSnapshot(snapshotDir);
    const kept = [];
    const dropped = [];
    for (const item of report.knowledge) {
      // What a model run submitted must quote what it cites; what the program wrote is checked where it quotes.
      const { rejected } = await validateKnowledgeBatch([item], snapshot, { quoteRequired: item.runId !== undefined });
      if (rejected.length > 0) {
        dropped.push({ id: item.id, title: item.title, category: item.category, reasons: rejected[0].reasons });
      } else {
        kept.push(item);
      }
    }
    if (dropped.length === 0) {
      console.log(`${id}: all ${kept.length} items pass.`);
      continue;
    }
    const gone = new Set(dropped.map((item) => item.id));
    const duration = report.stats.durationMs;
    report.knowledge = kept;
    report.relations = report.relations.filter((rel) => !gone.has(rel.fromId) && !gone.has(rel.toId));
    report.rejected.push(...dropped);
    const linked = new Set(report.relations.map((rel) => rel.id));
    for (const translation of Object.values(report.translations ?? {})) {
      for (const key of Object.keys(translation.knowledge ?? {})) {
        if (gone.has(key)) delete translation.knowledge[key];
      }
      for (const key of Object.keys(translation.relations ?? {})) {
        if (!linked.has(key)) delete translation.relations[key];
      }
    }
    assignKnowledgeToSections(report);
    recomputeStats(report, Date.now());
    report.stats.durationMs = duration;
    fs.writeFileSync(file, JSON.stringify(report));
    console.log(`${id}: ${kept.length} items pass, ${dropped.length} taken out:`);
    for (const item of dropped) {
      console.log(`  ${item.id}: ${item.reasons.join(' ')}`);
    }
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
