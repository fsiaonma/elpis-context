/**
 * Engineering knowledge schema for elpis-context (report contract).
 */

export const REPORT_SCHEMA_VERSION = 2;

export const KNOWLEDGE_SOURCE_TYPES = ['documented', 'static', 'inferred'] as const;
export type KnowledgeSourceType = (typeof KNOWLEDGE_SOURCE_TYPES)[number];

export const KNOWLEDGE_STATUSES = ['verified', 'inferred', 'needs_review', 'stale', 'contradicted'] as const;
export type KnowledgeStatus = (typeof KNOWLEDGE_STATUSES)[number];

export const KNOWLEDGE_CATEGORIES = [
  'overview',
  'domain',
  'module',
  'business_rule',
  'business_scenario',
  'data_entity',
  'api',
  'decision',
  'convention',
  'evolution',
  'onboarding',
  'gap',
] as const;
export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number];

export const RELATION_TYPES = [
  'belongs_to',
  'implements',
  'constrains',
  'related_to',
  'derived_from',
  'supersedes',
  'depends_on',
] as const;
export type KnowledgeRelationType = (typeof RELATION_TYPES)[number];

export interface KnowledgeEvidence {
  file: string;
  startLine?: number;
  endLine?: number;
  snippet?: string;
  commit?: string;
  sourceType: KnowledgeSourceType;
}

export interface KnowledgeItem {
  id: string;
  title: string;
  category: KnowledgeCategory;
  description: string;
  domain?: string;
  entities?: string[];
  sourceType: KnowledgeSourceType;
  sources?: string[];
  evidence: KnowledgeEvidence[];
  confidence: number;
  status: KnowledgeStatus;
  runId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeRelation {
  id: string;
  type: KnowledgeRelationType;
  fromId: string;
  toId: string;
  note?: string;
  evidence?: KnowledgeEvidence[];
}

export const CONTEXT_SECTION_KEYS = [
  'overview',
  'domainMap',
  'modules',
  'rules',
  'scenarios',
  'dataApi',
  'decisions',
  'conventions',
  'evolution',
  'onboarding',
  'gaps',
] as const;
export type ContextSectionKey = (typeof CONTEXT_SECTION_KEYS)[number];

export type SectionStatus = 'pending' | 'ready' | 'unavailable' | 'failed';

export interface ContextSection<TData = unknown> {
  status: SectionStatus;
  reason?: string;
  knowledgeIds: string[];
  relationIds: string[];
  graphIds: string[];
  data?: TData;
}

export type ReportLanguage = 'en' | 'zh';

export interface ReportRepo {
  name: string;
  source: 'github' | 'local';
  url?: string;
  path?: string;
  commit?: string;
  dirty?: boolean | null;
  branch?: string;
}

/** Domain map graph + module index for the report UI. */
export interface DomainMapData {
  domains: { id: string; name: string; summary: string; knowledgeId: string }[];
  graphId?: string;
}

/** The texts of a report in its other language. Evidence, ids and names of code stay as they are. */
export interface ReportTranslation {
  /** By knowledge id. */
  knowledge: Record<string, { title: string; description: string }>;
  /** Notes of relations, by relation id. */
  relations: Record<string, string>;
  /** Names of domains, by the name the report uses. */
  domains: Record<string, string>;
}

export interface ContextReport {
  schemaVersion: typeof REPORT_SCHEMA_VERSION;
  id: string;
  createdAt: string;
  updatedAt: string;
  language: ReportLanguage;
  repo: ReportRepo;
  /** Previous analysis commit when this run is incremental. */
  baseCommit?: string;
  sections: Record<ContextSectionKey, ContextSection>;
  knowledge: KnowledgeItem[];
  relations: KnowledgeRelation[];
  graphs: import('../evidence/types').Graph[];
  snippets: import('../evidence/types').Snippet[];
  rejected: KnowledgeRejection[];
  stats: {
    knowledge: Record<KnowledgeSourceType, number>;
    byStatus: Record<KnowledgeStatus, number>;
    rejected: number;
    durationMs?: number;
  };
  /** The second language of the report, written by the translator after the analysis. */
  translations?: Partial<Record<ReportLanguage, ReportTranslation>>;
  /** Optional external technical analysis ids (e.g. future third-party architecture reports). */
  technicalRef?: { externalAnalysisId?: string; stackClaimIds?: string[] };
}

export interface KnowledgeRejection {
  id?: string;
  title?: string;
  category?: string;
  reasons: string[];
}