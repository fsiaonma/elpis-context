import { randomUUID } from 'crypto';
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@fsiaonma/elpis/nest';
import { runStaticAnalysis } from '../../analyzers/static';
import { extractConventionHints } from '../../analyzers/conventions';
import { extractGitEvolution } from '../../analyzers/git-evolution';
import { createContextReport } from '../../context/report';
import type { ContextReport, ContextSectionKey, KnowledgeItem, ReportLanguage, ReportTranslation } from '../../context/knowledge-types';
import { assignKnowledgeToSections, recomputeStats } from '../../knowledge/assemble-sections';
import { validateKnowledgeBatch } from '../../knowledge/validate-knowledge';
import { buildStaticFacts } from '../../inference/facts';
import { AnalysisSession, closeSession, openSession, runContextFor, setTranslationJob } from '../../inference/session';
import { TranslationJob, TranslationSource, translationTask } from '../../inference/translations';
import type { SnapshotManifest } from '../../repo/snapshot';
import { RepoError } from '../../repo/errors';
import { createSnapshot, SnapshotLimits } from '../../repo/snapshot';
import { openSnapshot, SnapshotReader } from '../../repo/snapshot-reader';
import { assertLocalPathAllowed, parseRepoInput, RepoSource } from '../../repo/source';
import { AgentRunner, AgentRunOutcome, describeRunError } from './agent-runner';
import { AnalysisMeta, AnalysisStore } from './analysis.store';
import { ProgressHub, StageActivity, StageKey, StageState } from './progress';

const FALLBACK_LIMITS: SnapshotLimits = {
  maxFiles: 20_000,
  maxFileBytes: 1024 * 1024,
  maxTotalBytes: 100 * 1024 * 1024,
};
const FALLBACK_CLONE_TIMEOUT_MS = 5 * 60 * 1000;
const FALLBACK_AGENT_TIMEOUT_MS = 20 * 60 * 1000;

/** How many texts the translator is given in one run. */
const TRANSLATION_BATCH = 12;

export interface TranslationOutcome {
  language: ReportLanguage;
  /** Texts translated by this call. */
  translated: number;
  /** Texts that are still only in the language the report was written in. */
  untranslated: number;
  /** Why the translator stopped, when the model service refused or failed. Safe to show: no credentials. */
  error?: string;
}

type KnowledgeAgent = 'project-analyzer' | 'domain-analyzer' | 'rule-analyzer' | 'decision-analyzer';

/** One model run of the analysis: which agent, which part of the report it is asked for. */
interface KnowledgeTask {
  agent: KnowledgeAgent;
  /** What the agent is asked to write in this run. */
  ask: string;
  /** The sections that stay empty when this run fails. */
  sections: readonly ContextSectionKey[];
}

/** Run first, alone: the other runs are told which domains were found. */
const DOMAIN_TASK: KnowledgeTask = {
  agent: 'domain-analyzer',
  ask: 'Write the domain part only: the functional areas of this project (category domain).',
  sections: ['domainMap'],
};

const KNOWLEDGE_TASKS: readonly KnowledgeTask[] = [
  {
    agent: 'project-analyzer',
    ask: 'Write the overview and onboarding items of this project.',
    sections: ['overview', 'onboarding'],
  },
  {
    agent: 'domain-analyzer',
    ask: 'Write the module part only: the packages and directories that matter and their role (category module). Do not submit domain items again; link modules to the domains listed below.',
    sections: ['modules'],
  },
  {
    agent: 'rule-analyzer',
    ask: 'Write the rules part only: behaviours and invariants (category business_rule).',
    sections: ['rules'],
  },
  {
    agent: 'rule-analyzer',
    ask: 'Write the scenarios part only: end-to-end flows with ordered steps (category business_scenario).',
    sections: ['scenarios'],
  },
  {
    agent: 'rule-analyzer',
    ask: 'Write the data and interface part only: core data structures and public interfaces (categories data_entity and api).',
    sections: ['dataApi'],
  },
  {
    agent: 'decision-analyzer',
    ask: 'Write the decisions and conventions of this project.',
    sections: ['decisions', 'conventions'],
  },
];

/** Model runs that go on at the same time. */
const AGENT_CONCURRENCY = 3;
const NO_MODEL = 'No model is configured (ai.llm in config/config.local.js).';

/** Why a run left its part empty, by the way it ended. */
function endReason(outcome: AgentRunOutcome, agent: string): string {
  switch (outcome.ended) {
    case 'timeout':
      return `The model run for this part (${agent}) was stopped after ${Math.round(outcome.durationMs / 60000)} minutes without finishing.`;
    case 'error':
      return `The model run for this part (${agent}) failed: ${outcome.error ?? 'unknown error'}`;
    case 'max-iterations':
      return `The model run for this part (${agent}) used up its steps before submitting anything.`;
    default:
      return `The model run for this part (${agent}) found nothing it could support with evidence.`;
  }
}

const COARSE_STAGE: Partial<Record<StageKey, AnalysisMeta['stage']>> = {
  fetch: 'fetch',
  scan: 'static',
  collect: 'static',
  domains: 'agents',
  knowledge: 'agents',
  evidence: 'agents',
  graph: 'agents',
  report: 'agents',
};

interface RunControl {
  signal: AbortSignal;
  stage(key: StageKey, state: StageState, detail?: string): Promise<void>;
  activity(activity: StageActivity): void;
}

interface AgentSettings {
  timeoutMs?: number;
  reading?: Record<string, number>;
  evidence?: Record<string, number>;
  submissions?: Record<string, number>;
}

function positiveNumber(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function reportRepo(manifest: SnapshotManifest): ContextReport['repo'] {
  const source = manifest.source.kind;
  return {
    name: manifest.repoName,
    source,
    ...(manifest.source.kind === 'github' ? { url: manifest.source.url } : { path: manifest.source.path }),
    ...(manifest.commit ? { commit: manifest.commit } : {}),
    dirty: manifest.dirty,
    ...(manifest.branch ? { branch: manifest.branch } : {}),
  };
}

function agentTask(task: KnowledgeTask, report: ContextReport): string {
  const lang = report.language === 'zh' ? 'Simplified Chinese' : 'English';
  const domains = report.knowledge.filter((item) => item.category === 'domain');
  const known = domains.length
    ? `\n\nDomains already in the report. For "domain" use the short name in quotes exactly; in relations use the full id:\n${domains
        .map((item) => `- ${item.id} "${item.domain ?? item.title}": ${item.title}`)
        .join('\n')}`
    : '';
  return `${task.ask}\nWrite every title and description in ${lang}; keep names from the code as they are.${known}`;
}

function withhold(report: ContextReport, key: ContextSectionKey, status: 'unavailable' | 'failed', reason: string): void {
  report.sections[key].status = status;
  report.sections[key].reason = reason;
}

/**
 * What the previous analysis of this repository knew, kept where this run wrote nothing: a part that was
 * written again replaces the old one, a part that could not be written keeps what was known. An item
 * whose cited file is gone is marked stale.
 */
function mergePriorKnowledge(report: ContextReport, prior: ContextReport, snapshot: SnapshotReader): void {
  const fresh = new Set(report.knowledge.map((item) => item.category));
  const ids = new Set(report.knowledge.map((item) => item.id));
  for (const item of prior.knowledge) {
    if (fresh.has(item.category) || ids.has(item.id)) {
      continue;
    }
    const stale = item.evidence.some((cited) => !snapshot.file(cited.file));
    report.knowledge.push(stale ? { ...item, status: 'stale', updatedAt: new Date().toISOString() } : item);
    ids.add(item.id);
  }
  const linked = new Set(report.relations.map((rel) => rel.id));
  for (const rel of prior.relations) {
    if (!linked.has(rel.id) && ids.has(rel.fromId) && ids.has(rel.toId)) {
      report.relations.push(rel);
    }
  }
}

function keepLinkedRelations(report: ContextReport): void {
  const known = new Set(report.knowledge.map((item) => item.id));
  report.relations = report.relations.filter((rel) =>
    known.has(rel.fromId) && known.has(rel.toId) && rel.fromId !== rel.toId);
}

@Injectable()
export class AnalysisService implements OnModuleInit {
  private readonly logger = new Logger(AnalysisService.name);
  private readonly running = new Map<string, AbortController>();
  private readonly translating = new Set<string>();

  constructor(
    private readonly configService: ConfigService,
    private readonly store: AnalysisStore,
    @Optional() private readonly agentRunner?: AgentRunner,
    @Optional() private readonly progress: ProgressHub = new ProgressHub(),
  ) {}

  cancel(id: string): boolean {
    const controller = this.running.get(id);
    if (!controller) {
      return false;
    }
    controller.abort();
    return true;
  }

  async onModuleInit(): Promise<void> {
    for (const meta of await this.store.list()) {
      if (meta.status === 'running') {
        await this.store.save({
          ...meta,
          status: 'failed',
          error: { code: 'INTERRUPTED', message: 'The server stopped before this analysis finished.' },
          updatedAt: new Date().toISOString(),
        });
      }
    }
  }

  async create(input: string, language: ReportLanguage = 'en'): Promise<AnalysisMeta> {
    const source = await parseRepoInput(input);
    if (source.kind === 'local') {
      await assertLocalPathAllowed(source.path, {
        host: process.env.IP ?? '0.0.0.0',
        localRoots: this.localRoots(),
      });
    }
    const prior = await this.store.findLatestDoneByInput(source.kind === 'github' ? source.url : source.path);

    const now = new Date().toISOString();
    const meta: AnalysisMeta = {
      id: this.store.newId(),
      input: source.kind === 'github' ? source.url : source.path,
      repoName:
        source.kind === 'github'
          ? `${source.owner}/${source.repo}`
          : (source.path.split(/[\\/]/).pop() ?? source.path),
      source: source.kind,
      language,
      commit: null,
      dirty: null,
      status: 'running',
      stage: 'fetch',
      createdAt: now,
      updatedAt: now,
      ...(prior ? { priorAnalysisId: prior.id } : {}),
    };
    await this.store.save(meta);
    void this.run(meta, source, prior?.id);
    return meta;
  }

  private async run(initial: AnalysisMeta, source: RepoSource, priorId?: string): Promise<void> {
    const startedAt = Date.now();
    let meta = initial;
    const update = async (changes: Partial<AnalysisMeta>): Promise<void> => {
      meta = { ...meta, ...changes, updatedAt: new Date().toISOString() };
      await this.store.save(meta);
    };

    const controller = new AbortController();
    this.running.set(meta.id, controller);
    this.progress.open(meta.id);
    let current: StageKey = 'fetch';
    const control: RunControl = {
      signal: controller.signal,
      stage: async (key, state, detail) => {
        const progress = this.progress.set(meta.id, key, state, detail);
        const coarse = state === 'running' ? COARSE_STAGE[key] : undefined;
        await update({ progress, ...(coarse !== undefined ? { stage: coarse } : {}) });
      },
      activity: (activity) => this.progress.activity(meta.id, activity),
    };

    let report: ContextReport | undefined;
    let snapshot: SnapshotReader | undefined;
    let evolution: KnowledgeItem[] = [];
    const snapshotDir = this.store.snapshotDir(meta.id);

    const enter = async (key: StageKey): Promise<void> => {
      control.signal.throwIfAborted();
      current = key;
      await control.stage(key, 'running');
    };

    try {
      await enter('fetch');
      const manifest = await createSnapshot(source, {
        destDir: snapshotDir,
        limits: this.limits(),
        cloneTimeoutMs: positiveNumber(this.config().cloneTimeoutMs, FALLBACK_CLONE_TIMEOUT_MS),
        githubToken: this.githubToken(),
        onGitSnapshot: async (workDir) => {
          snapshot = await openSnapshot(snapshotDir);
          evolution = await extractGitEvolution(workDir, snapshot, meta.id, meta.language, control.signal);
        },
        signal: control.signal,
      });
      control.signal.throwIfAborted();
      await update({ commit: manifest.commit, dirty: manifest.dirty });

      report = createContextReport({
        id: meta.id,
        createdAt: meta.createdAt,
        language: meta.language,
        repo: reportRepo(manifest),
        ...(priorId ? { baseCommit: (await this.store.get(priorId))?.commit ?? undefined } : {}),
      });

      snapshot ??= await openSnapshot(snapshotDir);
      await control.stage('fetch', 'done');

      await enter('scan');
      const staticAnalysis = await runStaticAnalysis(snapshot, meta.language);
      report.technicalRef = { stackClaimIds: staticAnalysis.claims.slice(0, 20).map((c) => c.id) };
      await control.stage('scan', 'done');

      await enter('collect');
      const conventionItems = await extractConventionHints(snapshot, meta.id, meta.language);
      const { accepted: convOk, rejected: convBad } = await validateKnowledgeBatch(conventionItems, snapshot, {
        allowedSourceTypes: ['documented', 'static'],
      });
      report.knowledge.push(...convOk);
      report.rejected.push(...convBad.map((r) => ({ id: r.item?.id, reasons: r.reasons })));
      assignKnowledgeToSections(report);
      await this.store.saveReport(report);
      await control.stage('collect', 'done');

      const failures = new Map<ContextSectionKey, string>();
      const runner = this.agentRunner;
      const skipped = new Set<ContextSectionKey>();
      if (runner?.model().ready) {
        const settings = (this.config().agents ?? {}) as AgentSettings;
        const session = openSession({
          analysisId: report.id,
          snapshot,
          language: meta.language,
          facts: buildStaticFacts(staticAnalysis, snapshot),
          reading: settings.reading,
          evidence: settings.evidence,
          submissions: settings.submissions,
          existingKnowledgeIds: report.knowledge.map((k) => k.id),
        });

        await enter('domains');
        await this.runKnowledgeTask(runner, report, session, control, DOMAIN_TASK, 'domains', failures);
        const domainFailure = failures.get('domainMap');
        await control.stage('domains', domainFailure ? 'failed' : 'done', domainFailure);

        await enter('knowledge');
        const queue = [...KNOWLEDGE_TASKS];
        const written = report;
        const worker = async (): Promise<void> => {
          for (let task = queue.shift(); task; task = queue.shift()) {
            await this.runKnowledgeTask(runner, written, session, control, task, 'knowledge', failures);
          }
        };
        await Promise.all(Array.from({ length: AGENT_CONCURRENCY }, worker));
        closeSession(report.id);
        const failure = KNOWLEDGE_TASKS.flatMap((task) => task.sections)
          .map((key) => failures.get(key))
          .find(Boolean);
        await control.stage('knowledge', failure ? 'failed' : 'done', failure);
      } else {
        await control.stage('domains', 'skipped', NO_MODEL);
        await control.stage('knowledge', 'skipped', NO_MODEL);
        for (const task of [DOMAIN_TASK, ...KNOWLEDGE_TASKS]) {
          for (const key of task.sections) {
            skipped.add(key);
          }
        }
      }
      keepLinkedRelations(report);

      await enter('evidence');
      const { accepted: evoOk, rejected: evoBad } = await validateKnowledgeBatch(evolution, snapshot, {
        existingIds: new Set(report.knowledge.map((k) => k.id)),
      });
      report.knowledge.push(...evoOk);
      report.rejected.push(...evoBad.map((r) => ({ id: r.item?.id, reasons: r.reasons })));
      await control.stage('evidence', 'done');

      await enter('graph');
      const priorReport = priorId ? await this.store.getReport(priorId) : null;
      if (priorReport) {
        mergePriorKnowledge(report, priorReport, snapshot);
      }
      assignKnowledgeToSections(report);
      await control.stage('graph', 'done');

      await enter('report');
      for (const key of Object.keys(report.sections) as ContextSectionKey[]) {
        if (report.sections[key].status === 'pending') {
          const failure = failures.get(key);
          const reason = skipped.has(key) ? NO_MODEL : 'No knowledge was extracted for this section in this run.';
          withhold(report, key, failure ? 'failed' : 'unavailable', failure ?? reason);
        }
      }
      await control.stage('report', 'done');

      await enter('assemble');
      // The second language. A report that could not be translated is still a report.
      await this.translateReport(report, control.signal).catch((error) => {
        control.signal.throwIfAborted();
        this.logger.warn(`Analysis ${meta.id}: the report was not translated: ${describeRunError(error)}`);
      });
      control.signal.throwIfAborted();
      recomputeStats(report, startedAt);
      await this.store.saveReport(report);
      control.signal.throwIfAborted();
      await control.stage('assemble', 'done');

      await update({
        status: 'done',
        knowledgeCount: report.knowledge.length,
        claims: {
          static: report.stats.knowledge.static,
          inferred: report.stats.knowledge.inferred,
          verified: report.stats.knowledge.documented,
          rejected: report.rejected.length,
        },
      });
      this.progress.finish(meta.id, { status: 'done' });
    } catch (error) {
      if (control.signal.aborted) {
        const progress = this.progress.stopRemaining(meta.id);
        if (report && snapshot) {
          keepLinkedRelations(report);
          assignKnowledgeToSections(report);
          for (const key of Object.keys(report.sections) as ContextSectionKey[]) {
            if (report.sections[key].status === 'pending') {
              withhold(report, key, 'unavailable', 'The analysis was stopped before this section was ready.');
            }
          }
          recomputeStats(report, startedAt);
          await this.store.saveReport(report).catch(() => undefined);
        }
        await update({ status: 'cancelled', progress });
        this.progress.finish(meta.id, { status: 'cancelled' });
        return;
      }
      const known = error instanceof RepoError;
      if (!known) {
        this.logger.error(`Analysis ${meta.id} failed`, error instanceof Error ? error.stack : String(error));
      }
      const failure = known
        ? { code: error.code, message: error.message }
        : { code: 'INTERNAL', message: 'Unexpected error. See the server log.' };
      const progress = this.progress.set(meta.id, current, 'failed', failure.message);
      await update({ status: 'failed', error: failure, progress });
      this.progress.finish(meta.id, { status: 'failed', error: failure });
    } finally {
      closeSession(meta.id);
      this.running.delete(meta.id);
    }
  }

  private async runKnowledgeTask(
    runner: AgentRunner,
    report: ContextReport,
    session: AnalysisSession,
    control: RunControl,
    task: KnowledgeTask,
    stage: StageKey,
    failures: Map<ContextSectionKey, string>,
  ): Promise<void> {
    const { agent } = task;
    const settings = (this.config().agents ?? {}) as AgentSettings;
    const timeoutMs = positiveNumber(settings.timeoutMs, FALLBACK_AGENT_TIMEOUT_MS);
    control.signal.throwIfAborted();
    let outcome: AgentRunOutcome;
    try {
      outcome = await runner.run({
        agent,
        input: agentTask(task, report),
        context: runContextFor(report.id),
        timeoutMs,
        signal: control.signal,
        onProgress: (progress) =>
          control.activity({
            stage,
            modelCalls: progress.modelCalls,
            skillCalls: progress.skillCalls,
            action: progress.action,
          }),
      });
    } catch (error) {
      control.signal.throwIfAborted();
      outcome = { ended: 'error', error: describeRunError(error), durationMs: 0, modelCalls: 0, skillCalls: 0 };
    }
    control.signal.throwIfAborted();
    const submissions = session.knowledgeOf(agent);
    if (submissions) {
      report.rejected.push(...submissions.takeRejections());
      const existing = new Set(report.knowledge.map((k) => k.id));
      for (const item of submissions.getItems()) {
        if (!existing.has(item.id)) {
          report.knowledge.push(item);
          existing.add(item.id);
          session.knowledgeIds.add(item.id);
        }
      }
      // Runs of one agent share their submissions: add each relation once.
      const linked = new Set(report.relations.map((rel) => rel.id));
      report.relations.push(...submissions.getRelations().filter((rel) => !linked.has(rel.id)));
    }
    if (outcome.record) {
      // A run that was cut short has no id of its own; it is kept all the same, so that it can be looked at.
      const runId = outcome.runId ?? `cut-${randomUUID()}`;
      await this.store.saveRun(report.id, { runId, ...outcome.record }).catch(() => undefined);
    }
    if (outcome.ended !== 'completed') {
      this.logger.warn(`${agent} ended as ${outcome.ended}${outcome.error ? `: ${outcome.error}` : ''}`);
      for (const key of task.sections) {
        failures.set(key, endReason(outcome, agent));
      }
    }
    await this.store.saveReport(report);
  }

  /**
   * Give a finished report its other language. Only texts are added; knowledge, evidence and relations stay as they are.
   * Null when there is no such report or it is being analysed or translated right now.
   */
  async translate(id: string): Promise<TranslationOutcome | null> {
    if (this.running.has(id) || this.translating.has(id)) {
      return null;
    }
    this.translating.add(id);
    try {
      const report = await this.store.getReport(id);
      if (!report) {
        return null;
      }
      const outcome = await this.translateReport(report);
      await this.store.saveReport(report);
      return outcome;
    } finally {
      this.translating.delete(id);
    }
  }

  /** What the agents wrote is sent to the configured model; files of the repository are not. */
  private async translateReport(report: ContextReport, signal?: AbortSignal): Promise<TranslationOutcome> {
    const target: ReportLanguage = report.language === 'zh' ? 'en' : 'zh';
    const prior = report.translations?.[target];
    const done: ReportTranslation = {
      knowledge: { ...prior?.knowledge },
      relations: { ...prior?.relations },
      domains: { ...prior?.domains },
    };

    const sources: TranslationSource[] = [];
    const domains = new Set<string>();
    for (const item of report.knowledge) {
      if (!done.knowledge[item.id]) {
        sources.push({ id: `k:${item.id}`, label: item.title, text: item.description });
      }
      if (item.domain && !done.domains[item.domain]) {
        domains.add(item.domain);
      }
    }
    for (const relation of report.relations) {
      if (relation.note && !done.relations[relation.id]) {
        sources.push({ id: `r:${relation.id}`, text: relation.note });
      }
    }
    for (const domain of domains) {
      sources.push({ id: `d:${domain}`, text: domain });
    }

    let translated = 0;
    let failure: string | undefined;
    const model = this.agentRunner?.model();
    if (sources.length > 0 && !(this.agentRunner && model?.ready)) {
      failure = NO_MODEL;
    }
    if (sources.length > 0 && this.agentRunner && model?.ready) {
      const settings = (this.config().agents ?? {}) as AgentSettings;
      const timeoutMs = positiveNumber(settings.timeoutMs, FALLBACK_AGENT_TIMEOUT_MS);
      for (let start = 0; start < sources.length && failure === undefined; start += TRANSLATION_BATCH) {
        signal?.throwIfAborted();
        const job = new TranslationJob(target, sources.slice(start, start + TRANSLATION_BATCH));
        setTranslationJob(report.id, job);
        try {
          const outcome = await this.agentRunner.run({
            agent: 'translator',
            input: translationTask(job),
            context: runContextFor(report.id),
            timeoutMs,
            ...(signal ? { signal } : {}),
          });
          signal?.throwIfAborted();
          if (outcome.ended !== 'completed') {
            this.logger.warn(`translator ended as ${outcome.ended}${outcome.error ? `: ${outcome.error}` : ''}`);
          }
          // A service that refuses once refuses the next batch too.
          if (outcome.ended === 'error') {
            failure = outcome.error ?? 'The model service failed.';
          }
        } finally {
          setTranslationJob(report.id, undefined);
        }
        for (const [id, item] of job.results()) {
          const key = id.slice(2);
          if (id.startsWith('k:')) {
            done.knowledge[key] = { title: item.label ?? '', description: item.text };
          } else if (id.startsWith('r:')) {
            done.relations[key] = item.text;
          } else {
            done.domains[key] = item.text;
          }
          translated += 1;
        }
      }
    }
    if (translated > 0 || prior) {
      report.translations = { ...report.translations, [target]: done };
      report.updatedAt = new Date().toISOString();
    }
    return {
      language: target,
      translated,
      untranslated: sources.length - translated,
      ...(failure !== undefined ? { error: failure } : {}),
    };
  }

  private config(): Record<string, unknown> {
    return (this.configService.get('context') ?? {}) as Record<string, unknown>;
  }

  private limits(): SnapshotLimits {
    const configured = (this.config().limits ?? {}) as Partial<SnapshotLimits>;
    return {
      maxFiles: positiveNumber(configured.maxFiles, FALLBACK_LIMITS.maxFiles),
      maxFileBytes: positiveNumber(configured.maxFileBytes, FALLBACK_LIMITS.maxFileBytes),
      maxTotalBytes: positiveNumber(configured.maxTotalBytes, FALLBACK_LIMITS.maxTotalBytes),
    };
  }

  private localRoots(): string[] {
    const configured = this.config().localRoots;
    return Array.isArray(configured)
      ? configured.filter((root): root is string => typeof root === 'string' && root !== '')
      : [];
  }

  private githubToken(): string | undefined {
    const github = this.config().github as { token?: string } | undefined;
    const token = github?.token;
    return typeof token === 'string' && token !== '' ? token : undefined;
  }
}