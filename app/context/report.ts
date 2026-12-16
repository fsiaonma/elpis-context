import {
  CONTEXT_SECTION_KEYS,
  ContextReport,
  ContextSection,
  ContextSectionKey,
  REPORT_SCHEMA_VERSION,
  ReportLanguage,
  ReportRepo,
} from './knowledge-types';

export class ReportFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReportFormatError';
  }
}

export interface ReportInit {
  id: string;
  createdAt: string;
  language: ReportLanguage;
  repo: ReportRepo;
  baseCommit?: string;
}

export function createContextReport(init: ReportInit): ContextReport {
  const sections = {} as Record<ContextSectionKey, ContextSection>;
  for (const key of CONTEXT_SECTION_KEYS) {
    sections[key] = { status: 'pending', knowledgeIds: [], relationIds: [], graphIds: [] };
  }
  const now = init.createdAt;
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    id: init.id,
    createdAt: now,
    updatedAt: now,
    language: init.language,
    repo: init.repo,
    ...(init.baseCommit !== undefined ? { baseCommit: init.baseCommit } : {}),
    sections,
    knowledge: [],
    relations: [],
    graphs: [],
    snippets: [],
    rejected: [],
    stats: {
      knowledge: { documented: 0, static: 0, inferred: 0 },
      byStatus: { verified: 0, inferred: 0, needs_review: 0, stale: 0, contradicted: 0 },
      rejected: 0,
    },
  };
}

export function parseContextReport(value: unknown): ContextReport {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ReportFormatError('Not a report: expected a JSON object.');
  }
  const version = (value as { schemaVersion?: unknown }).schemaVersion;
  if (version !== REPORT_SCHEMA_VERSION) {
    throw new ReportFormatError(
      `This report uses schema version ${String(version)}; elpis-context reads version ${REPORT_SCHEMA_VERSION}.`,
    );
  }
  return value as ContextReport;
}