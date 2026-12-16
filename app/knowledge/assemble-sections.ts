import type { ContextReport, ContextSectionKey, DomainMapData, KnowledgeItem } from '../context/knowledge-types';

const SECTION_FOR_CATEGORY: Partial<Record<KnowledgeItem['category'], ContextSectionKey>> = {
  overview: 'overview',
  domain: 'domainMap',
  module: 'modules',
  business_rule: 'rules',
  business_scenario: 'scenarios',
  data_entity: 'dataApi',
  api: 'dataApi',
  decision: 'decisions',
  convention: 'conventions',
  evolution: 'evolution',
  onboarding: 'onboarding',
  gap: 'gaps',
};

export function assignKnowledgeToSections(report: ContextReport): void {
  for (const key of Object.keys(report.sections) as ContextSectionKey[]) {
    report.sections[key].knowledgeIds = [];
    report.sections[key].relationIds = [];
  }
  for (const item of report.knowledge) {
    const section = SECTION_FOR_CATEGORY[item.category] ?? 'gaps';
    report.sections[section].knowledgeIds.push(item.id);
  }
  for (const rel of report.relations) {
    for (const key of Object.keys(report.sections) as ContextSectionKey[]) {
      if (report.sections[key].knowledgeIds.includes(rel.fromId) || report.sections[key].knowledgeIds.includes(rel.toId)) {
        report.sections[key].relationIds.push(rel.id);
      }
    }
  }
  const domains = report.knowledge
    .filter((k) => k.category === 'domain')
    .map((k) => ({ id: k.id, name: k.title, summary: k.description, knowledgeId: k.id }));
  if (domains.length) {
    const section = report.sections.domainMap;
    section.status = 'ready';
    section.data = { domains } satisfies DomainMapData;
  }
  for (const key of Object.keys(report.sections) as ContextSectionKey[]) {
    const section = report.sections[key];
    if (section.knowledgeIds.length > 0 && section.status === 'pending') {
      section.status = 'ready';
    }
  }
}

export function recomputeStats(report: ContextReport, startedAt: number): void {
  report.stats.knowledge = { documented: 0, static: 0, inferred: 0 };
  report.stats.byStatus = { verified: 0, inferred: 0, needs_review: 0, stale: 0, contradicted: 0 };
  for (const item of report.knowledge) {
    report.stats.knowledge[item.sourceType] += 1;
    report.stats.byStatus[item.status] += 1;
  }
  report.stats.rejected = report.rejected.length;
  report.stats.durationMs = Date.now() - startedAt;
  report.updatedAt = new Date().toISOString();
}