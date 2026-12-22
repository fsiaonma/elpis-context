import { randomUUID } from 'crypto';
import type {
  KnowledgeCategory,
  KnowledgeItem,
  KnowledgeRejection,
  KnowledgeRelation,
  KnowledgeRelationType,
  KnowledgeSourceType,
  KnowledgeStatus,
} from '../context/knowledge-types';
import type { EvidenceLimits } from '../evidence/validator';
import { DEFAULT_SUBMISSION_LIMITS } from '../inference/submissions';
import type { SnapshotReader } from '../repo/snapshot-reader';
import { validateKnowledgeBatch } from './validate-knowledge';

export interface KnowledgeSubmitInput {
  items?: unknown;
  relations?: unknown;
}

export interface KnowledgeSubmitResult {
  accepted: string[];
  rejected: { id?: string; problems: string[] }[];
  totals: { items: number; relations: number };
}

const VALID_CATEGORIES = new Set<string>([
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
]);

const VALID_RELATIONS = new Set<string>([
  'belongs_to',
  'implements',
  'constrains',
  'related_to',
  'derived_from',
  'supersedes',
  'depends_on',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An item as the report keeps it, or why it cannot be one. */
function parseItem(raw: unknown, idPrefix: string, now: string): KnowledgeItem | string {
  if (!isRecord(raw)) {
    return 'an item must be an object.';
  }
  const id = typeof raw.id === 'string' && raw.id.length ? `${idPrefix}-${raw.id}` : `${idPrefix}-${randomUUID().slice(0, 8)}`;
  // Without it the item would land in the wrong part of the report.
  const category = typeof raw.category === 'string' ? raw.category : '';
  if (!VALID_CATEGORIES.has(category)) {
    return `category is required and must be one of: ${[...VALID_CATEGORIES].join(', ')}.`;
  }
  const sourceType = (typeof raw.sourceType === 'string' ? raw.sourceType : 'inferred') as KnowledgeSourceType;
  const status = (typeof raw.status === 'string' ? raw.status : 'inferred') as KnowledgeStatus;
  const evidenceRaw = Array.isArray(raw.evidence) ? raw.evidence : [];
  const evidence = evidenceRaw
    .filter(isRecord)
    .map((ev) => ({
      file: String(ev.file ?? ''),
      ...(typeof ev.startLine === 'number' ? { startLine: ev.startLine } : {}),
      ...(typeof ev.endLine === 'number' ? { endLine: ev.endLine } : {}),
      ...(typeof ev.snippet === 'string' ? { snippet: ev.snippet } : {}),
      ...(typeof ev.commit === 'string' ? { commit: ev.commit } : {}),
      sourceType: (typeof ev.sourceType === 'string' ? ev.sourceType : sourceType) as KnowledgeSourceType,
    }));
  return {
    id,
    title: String(raw.title ?? 'Untitled'),
    category: category as KnowledgeCategory,
    description: String(raw.description ?? ''),
    ...(typeof raw.domain === 'string' ? { domain: raw.domain } : {}),
    ...(Array.isArray(raw.entities) ? { entities: raw.entities.map(String) } : {}),
    sourceType,
    ...(Array.isArray(raw.sources) ? { sources: raw.sources.map(String) } : {}),
    evidence,
    confidence: typeof raw.confidence === 'number' ? raw.confidence : 0.6,
    status,
    createdAt: now,
    updatedAt: now,
  };
}

function parseRelation(raw: unknown, idPrefix: string, known: (id: string) => boolean): KnowledgeRelation | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const type = typeof raw.type === 'string' ? raw.type : '';
  if (!VALID_RELATIONS.has(type)) {
    return undefined;
  }
  const fromId = typeof raw.fromId === 'string' ? raw.fromId : '';
  const toId = typeof raw.toId === 'string' ? raw.toId : '';
  if (!fromId || !toId) {
    return undefined;
  }
  // An id is written either in full (an item of another agent) or as the agent chose it, without its prefix.
  const resolve = (id: string): string => (known(id) ? id : id.startsWith(`${idPrefix}-`) ? id : `${idPrefix}-${id}`);
  const id = typeof raw.id === 'string' && raw.id.length ? `${idPrefix}-${raw.id}` : `${idPrefix}-rel-${randomUUID().slice(0, 8)}`;
  return {
    id,
    type: type as KnowledgeRelationType,
    fromId: resolve(fromId),
    toId: resolve(toId),
    ...(typeof raw.note === 'string' ? { note: raw.note } : {}),
  };
}

export class KnowledgeSubmissions {
  private readonly attempts = new Map<string, number>();
  private readonly rejected: KnowledgeRejection[] = [];
  private readonly items = new Map<string, KnowledgeItem>();
  private readonly relations = new Map<string, KnowledgeRelation>();
  runId: string | undefined;

  constructor(
    private readonly idPrefix: string,
    private readonly snapshot: SnapshotReader,
    private readonly existingIds: Set<string>,
    private readonly maxAttempts = DEFAULT_SUBMISSION_LIMITS.maxAttempts,
    private readonly evidence?: Partial<EvidenceLimits>,
  ) {}

  /** Concurrent runs of one agent share submissions. Count each rejection once. */
  takeRejections(): KnowledgeRejection[] {
    return this.rejected.splice(0);
  }

  getItems(): KnowledgeItem[] {
    return [...this.items.values()];
  }

  getRelations(): KnowledgeRelation[] {
    return [...this.relations.values()];
  }

  async submit(input: unknown, runId?: string): Promise<KnowledgeSubmitResult> {
    if (runId !== undefined) {
      this.runId = runId;
    }
    const result: KnowledgeSubmitResult = { accepted: [], rejected: [], totals: { items: this.items.size, relations: this.relations.size } };
    if (!isRecord(input)) {
      const problems = ['input must be an object.'];
      this.rejected.push({ reasons: problems });
      result.rejected.push({ problems });
      return result;
    }
    const now = new Date().toISOString();
    const parsed: KnowledgeItem[] = [];
    const rawItems = input.items;
    if (Array.isArray(rawItems)) {
      for (const raw of rawItems) {
        const item = parseItem(raw, this.idPrefix, now);
        if (typeof item === 'string') {
          const id = isRecord(raw) && typeof raw.id === 'string' ? raw.id : undefined;
          result.rejected.push({ ...(id !== undefined ? { id } : {}), problems: [item] });
        } else {
          const attempts = this.attempts.get(item.id) ?? 0;
          if (attempts >= this.maxAttempts) {
            result.rejected.push({ id: item.id, problems: [`Submission limit reached (${this.maxAttempts} attempts).`] });
            continue;
          }
          this.attempts.set(item.id, attempts + 1);
          parsed.push(item);
        }
      }
    }
    const { accepted, rejected } = await validateKnowledgeBatch(parsed, this.snapshot, {
      existingIds: new Set([...this.existingIds, ...this.items.keys()]),
      runId,
      quoteRequired: true,
      evidence: this.evidence,
    });
    for (const item of accepted) {
      this.items.set(item.id, item);
      this.existingIds.add(item.id);
      result.accepted.push(item.id);
    }
    for (const r of rejected) {
      result.rejected.push({ id: r.item?.id, problems: r.reasons });
    }
    const rawRelations = input.relations;
    if (Array.isArray(rawRelations)) {
      for (const raw of rawRelations) {
        const rel = parseRelation(raw, this.idPrefix, (id) => this.existingIds.has(id));
        if (rel) {
          this.relations.set(rel.id, rel);
        }
      }
    }
    for (const { id, problems } of result.rejected) {
      this.rejected.push({ id, reasons: problems });
    }
    result.totals = { items: this.items.size, relations: this.relations.size };
    return result;
  }
}