import type { KnowledgeEvidence, KnowledgeItem, KnowledgeSourceType } from '../context/knowledge-types';
import { DEFAULT_EVIDENCE_LIMITS, type EvidenceLimits } from '../evidence/validator';
import type { SnapshotReader } from '../repo/snapshot-reader';
import { normalizeRepoPath } from '../inference/paths';

export interface ValidateOptions {
  evidence?: Partial<EvidenceLimits>;
  allowedSourceTypes?: readonly KnowledgeSourceType[];
  existingIds?: Set<string>;
  runId?: string;
  /**
   * Every piece of evidence must quote the lines it cites, whatever its source type. Set for what a model
   * submits: calling a quote "documented" does not excuse it from being there.
   */
  quoteRequired?: boolean;
}

export interface ValidatedKnowledge {
  accepted: KnowledgeItem[];
  rejected: { item?: Partial<KnowledgeItem>; reasons: string[] }[];
}

function lineCount(evidence: KnowledgeEvidence): number {
  if (evidence.startLine === undefined || evidence.endLine === undefined) {
    return 0;
  }
  return evidence.endLine - evidence.startLine + 1;
}

async function checkEvidence(
  evidence: KnowledgeEvidence,
  snapshot: SnapshotReader,
  quoteRequired: boolean,
  limits: EvidenceLimits,
): Promise<string[]> {
  const problems: string[] = [];
  const normalized = normalizeRepoPath(evidence.file);
  if (!normalized.ok) {
    problems.push(normalized.error);
    return problems;
  }
  const file = normalized.path;
  if (!file) {
    problems.push('evidence.file is required.');
    return problems;
  }
  const entry = snapshot.file(file);
  if (!entry) {
    problems.push(`file not found: ${file}`);
    return problems;
  }
  if (entry.kind !== 'text') {
    problems.push(`file not readable as text: ${file}`);
    return problems;
  }
  const strict = quoteRequired || evidence.sourceType === 'inferred';
  if (evidence.startLine === undefined || evidence.endLine === undefined) {
    if (strict) {
      problems.push('evidence requires startLine and endLine.');
    }
    return problems;
  }
  const allLines = await snapshot.readLines(file);
  const lines = allLines.slice(evidence.startLine - 1, evidence.endLine);
  if (lines.length === 0 || evidence.endLine > allLines.length) {
    problems.push('line range out of bounds.');
  } else if (lineCount(evidence) > limits.maxLines) {
    problems.push(`evidence spans too many lines (max ${limits.maxLines}).`);
  } else if (evidence.snippet !== undefined) {
    const haystack = lines.join('\n');
    const needle = evidence.snippet.replace(/\r\n/g, '\n').trim();
    if (strict && needle.replace(/\s/g, '').length < limits.minQuoteChars) {
      problems.push(`snippet too short (min ${limits.minQuoteChars} non-space chars).`);
    } else if (!haystack.includes(needle) && !haystack.replace(/\s+/g, ' ').includes(needle.replace(/\s+/g, ' '))) {
      problems.push(`snippet does not match lines ${evidence.startLine}-${evidence.endLine} of ${file}. Copy it from what read-file returned.`);
    }
  } else if (strict) {
    problems.push('evidence requires snippet.');
  }
  return problems;
}

export async function validateKnowledgeBatch(
  items: KnowledgeItem[],
  snapshot: SnapshotReader,
  options: ValidateOptions = {},
): Promise<ValidatedKnowledge> {
  const limits = { ...DEFAULT_EVIDENCE_LIMITS, ...options.evidence };
  const allowed = options.allowedSourceTypes ?? ['documented', 'static', 'inferred'];
  const existing = options.existingIds ?? new Set<string>();
  const accepted: KnowledgeItem[] = [];
  const rejected: ValidatedKnowledge['rejected'] = [];

  for (const item of items) {
    const reasons: string[] = [];
    if (!item.id || existing.has(item.id)) {
      reasons.push('duplicate or missing id.');
    }
    if (!allowed.includes(item.sourceType)) {
      reasons.push(`sourceType ${item.sourceType} not allowed.`);
    }
    if (!item.evidence?.length) {
      reasons.push('at least one evidence entry required.');
    }
    if (item.sourceType === 'inferred' && item.status === 'verified') {
      reasons.push('inferred knowledge cannot be marked verified.');
    }
    for (const ev of item.evidence ?? []) {
      reasons.push(...(await checkEvidence(ev, snapshot, options.quoteRequired === true, limits)));
    }
    if (reasons.length) {
      rejected.push({ item, reasons });
    } else {
      const finalized: KnowledgeItem = {
        ...item,
        ...(options.runId !== undefined ? { runId: options.runId } : {}),
      };
      accepted.push(finalized);
      existing.add(item.id);
    }
  }
  return { accepted, rejected };
}