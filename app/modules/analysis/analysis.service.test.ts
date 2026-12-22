import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import type { ConfigService } from '@fsiaonma/elpis/nest';
import { CONTEXT_SECTION_KEYS } from '../../context/knowledge-types';
import { runContextFor, sessionOf } from '../../inference/session';
import { gitText } from '../../repo/git';
import { RepoError } from '../../repo/errors';
import readFile from '../../skills/read-file.skill';
import submitKnowledge from '../../skills/submit-knowledge.skill';
import submitTranslations from '../../skills/submit-translations.skill';
import { AgentRunner, AgentRunOutcome, AgentRunRequest } from './agent-runner';
import { AnalysisService } from './analysis.service';
import { AnalysisMeta, AnalysisStore } from './analysis.store';
import { ProgressEvent, ProgressHub } from './progress';

let tmp: string;
let project: string;
let counter = 0;
const originalIp = process.env.IP;

before(async () => {
  tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'context-service-')));
  project = path.join(tmp, 'project');
  await fs.mkdir(project);
  await fs.writeFile(path.join(project, 'a.ts'), "import { b } from './b';\nexport const a = b;\n");
  await fs.writeFile(path.join(project, 'b.ts'), 'export const b = 1;\n');
});

afterEach(() => {
  if (originalIp === undefined) {
    delete process.env.IP;
  } else {
    process.env.IP = originalIp;
  }
});

after(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

/** A service with its own data directory and the given `context` settings. */
function setup(context: Record<string, unknown> = {}, runner?: AgentRunner) {
  counter += 1;
  const dataDir = path.join(tmp, `data${counter}`);
  const values: Record<string, unknown> = { context: { ...context, dataDir }, 'context.dataDir': dataDir };
  const config = { get: (key: string) => values[key] } as unknown as ConfigService;
  const store = new AnalysisStore(config);
  const hub = new ProgressHub();
  return { dataDir, store, hub, service: new AnalysisService(config, store, runner, hub) };
}

async function waitUntilSettled(store: AnalysisStore, id: string): Promise<AnalysisMeta> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const meta = await store.get(id);
    if (meta && meta.status !== 'running') {
      return meta;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`analysis ${id} did not settle`);
}

async function rejectsWith(promise: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof RepoError, `expected RepoError, got ${String(error)}`);
    assert.equal(error.code, code);
    return true;
  });
}

test('a local path on loopback is recorded as running, then done with a snapshot', async () => {
  process.env.IP = '127.0.0.1';
  const { dataDir, store, service } = setup();

  const created = await service.create(project);
  assert.equal(created.status, 'running');
  assert.equal(created.stage, 'fetch');
  assert.equal(created.source, 'local');
  assert.equal(created.repoName, 'project');
  assert.equal(created.input, project);

  const settled = await waitUntilSettled(store, created.id);
  assert.equal(settled.status, 'done');
  assert.equal(settled.error, undefined);
  assert.deepEqual((await store.list()).map((meta) => meta.id), [created.id]);
  assert.ok(existsSync(path.join(dataDir, 'repos', created.id, 'snapshot.json')));
  assert.ok(existsSync(path.join(dataDir, 'repos', created.id, 'files', 'a.ts')));
});

test('a local path is refused when the server listens beyond loopback', async () => {
  for (const ip of ['0.0.0.0', undefined]) {
    if (ip === undefined) {
      delete process.env.IP;
    } else {
      process.env.IP = ip;
    }
    const { store, service } = setup();

    await rejectsWith(service.create(project), 'LOCAL_PATH_NOT_ALLOWED');
    assert.deepEqual(await store.list(), [], 'a refused request must not leave a record');
  }
});

test('localRoots allows listed directories on any address and nothing else', async () => {
  process.env.IP = '0.0.0.0';
  const { store, service } = setup({ localRoots: [project] });

  const created = await service.create(project);
  assert.equal((await waitUntilSettled(store, created.id)).status, 'done');
  await rejectsWith(service.create(tmp), 'LOCAL_PATH_NOT_ALLOWED');
});

test('invalid input is rejected before anything is recorded', async () => {
  process.env.IP = '127.0.0.1';
  const { store, service } = setup();

  await rejectsWith(service.create('https://gitlab.com/a/b'), 'INVALID_INPUT');
  await rejectsWith(service.create(path.join(tmp, 'missing')), 'INVALID_INPUT');
  assert.deepEqual(await store.list(), []);
});

test('a repository over the configured limit ends as failed with the reason and no snapshot', async () => {
  process.env.IP = '127.0.0.1';
  const { dataDir, store, service } = setup({ limits: { maxFiles: 1 } });

  const created = await service.create(project);
  const settled = await waitUntilSettled(store, created.id);

  assert.equal(settled.status, 'failed');
  assert.equal(settled.error?.code, 'TOO_MANY_FILES');
  assert.match(settled.error?.message ?? '', /2 files/);
  assert.match(settled.error?.message ?? '', /limit is 1/);
  assert.equal(existsSync(path.join(dataDir, 'repos', created.id)), false);
});

test('an analysis left running by a previous process is marked as interrupted at startup', async () => {
  const { store, service } = setup();
  const now = new Date().toISOString();
  const base: AnalysisMeta = {
    id: store.newId(),
    input: project,
    repoName: 'project',
    source: 'local',
    language: 'en',
    commit: null,
    dirty: null,
    status: 'running',
    stage: 'fetch',
    createdAt: now,
    updatedAt: now,
  };
  const finished: AnalysisMeta = { ...base, id: store.newId(), status: 'done' };
  await store.save(base);
  await store.save(finished);

  await service.onModuleInit();

  const interrupted = await store.get(base.id);
  assert.equal(interrupted?.status, 'failed');
  assert.equal(interrupted?.error?.code, 'INTERRUPTED');
  assert.equal((await store.get(finished.id))?.status, 'done');
});

test('ids that are not analysis ids never reach the file system', async () => {
  const { store } = setup();
  assert.equal(await store.get('../../etc'), null);
  assert.throws(() => store.snapshotDir('../../etc'));
});
function watch(hub: ProgressHub, id: string): ProgressEvent[] {
  const events: ProgressEvent[] = [];
  assert.ok(hub.subscribe(id, (event) => events.push(event)), 'the analysis is tracked as soon as it is created');
  return events;
}

const stageLine = (events: ProgressEvent[]): string[] =>
  events.flatMap((event) => (event.event === 'step' ? [`${event.data.key}:${event.data.state}`] : event.event === 'done' ? [`done:${event.data.status}`] : []));

test('on Windows, a metadata write waits for a read of the same file', {
  skip: process.platform !== 'win32',
}, async (t) => {
  process.env.IP = '127.0.0.1';
  const { dataDir, store, service } = setup();
  const created = await service.create(project);
  const settled = await waitUntilSettled(store, created.id);
  const target = path.join(dataDir, 'analyses', created.id, 'meta.json');
  const readFile = fs.readFile;
  let markReadStarted!: () => void;
  let releaseRead!: () => void;
  const readStarted = new Promise<void>((resolve) => { markReadStarted = resolve; });
  const holdRead = new Promise<void>((resolve) => { releaseRead = resolve; });
  t.mock.method(fs, 'readFile', async (file: string, encoding: BufferEncoding) => {
    if (file === target) {
      markReadStarted();
      await holdRead;
    }
    return readFile(file, encoding);
  });
  const mkdir = t.mock.method(fs, 'mkdir', fs.mkdir);

  const reading = store.get(created.id);
  await readStarted;
  const updated = { ...settled, status: 'failed' as const };
  const writing = store.save(updated);
  try {
    assert.equal(mkdir.mock.callCount(), 0);
  } finally {
    releaseRead();
    await writing;
  }

  assert.deepEqual(await reading, settled);
  assert.deepEqual(await store.get(created.id), updated);
});

test('on Windows, a busy metadata file does not stop an analysis from finishing', {
  skip: process.platform !== 'win32',
}, async (t) => {
  process.env.IP = '127.0.0.1';
  const { store, service } = setup();
  const rename = fs.rename;
  let temporaryToRetry: string | undefined;
  let assembleAttempts = 0;
  t.mock.method(fs, 'rename', async (temporary: string, target: string) => {
    if (path.basename(target) === 'meta.json') {
      const meta = JSON.parse(await fs.readFile(temporary, 'utf8')) as AnalysisMeta;
      if (meta.status === 'running' && meta.progress?.some(({ key, state }) => key === 'assemble' && state === 'running')) {
        assembleAttempts += 1;
        if (assembleAttempts === 1) {
          temporaryToRetry = temporary;
          throw Object.assign(new Error('Sharing violation'), { code: 'EPERM' });
        }
        assert.equal(temporary, temporaryToRetry);
      }
    }
    await rename(temporary, target);
  });

  const created = await service.create(project);
  const settled = await waitUntilSettled(store, created.id);

  assert.ok(assembleAttempts >= 2);
  assert.equal(settled.status, 'done');
  assert.equal(settled.progress?.find(({ key }) => key === 'assemble')?.state, 'done');
  assert.ok(await store.getReport(created.id));
});

test('a failed metadata replacement preserves the previous file and cleans up the temporary file', async (t) => {
  process.env.IP = '127.0.0.1';
  const { dataDir, store, service } = setup();
  const created = await service.create(project);
  const settled = await waitUntilSettled(store, created.id);
  assert.equal(settled.status, 'done');

  const locked = Object.assign(new Error('File is busy'), { code: 'EBUSY' });
  const rename = t.mock.method(fs, 'rename', async () => { throw locked; });
  await assert.rejects(store.save({ ...settled, status: 'failed' }), (error) => error === locked);

  assert.equal(rename.mock.callCount(), process.platform === 'win32' ? 5 : 1);
  assert.deepEqual(await store.get(created.id), settled);
  const files = await fs.readdir(path.join(dataDir, 'analyses', created.id));
  assert.ok(files.every((name) => !name.endsWith('.tmp')));
});


test('evolution cites the snapshot commit and never borrows an enclosing repository', async () => {
  process.env.IP = '127.0.0.1';
  const repo = await fs.mkdtemp(path.join(tmp, 'history-'));
  const sub = path.join(repo, 'sub');
  await fs.mkdir(sub);
  for (const dir of [repo, sub]) {
    await fs.writeFile(path.join(dir, 'main.ts'), 'export const value = 42;\n');
  }
  await fs.writeFile(path.join(repo, '.env'), 'IGNORED=1\n');
  const git = (...args: string[]) => gitText(args, { cwd: repo });
  await git('init', '-q');
  await git('add', '-f', '.');
  await git('-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false',
    'commit', '-qm', 'introduce | value');
  const { store, service } = setup();
  const root = await service.create(repo);
  const settled = await waitUntilSettled(store, root.id);
  const report = await store.getReport(root.id);
  const change = report?.knowledge.find((item) => item.category === 'evolution');
  assert.equal(change?.title, 'introduce | value');
  assert.equal(change?.evidence[0].commit, settled.commit);
  assert.equal(change?.evidence[0].file, 'main.ts');
  const nested = await service.create(sub);
  await waitUntilSettled(store, nested.id);
  assert.deepEqual((await store.getReport(nested.id))?.sections.evolution.knowledgeIds, []);
});

type Script = (request: AgentRunRequest) => Promise<Partial<AgentRunOutcome> | void>;

class ScriptedRunner extends AgentRunner {
  readonly requests: AgentRunRequest[] = [];

  constructor(private readonly script: Script = async () => {}, public ready = true) {
    super();
  }

  model() {
    return { ready: this.ready, model: 'scripted-1', endpoint: 'models.example.com' };
  }

  async run(request: AgentRunRequest): Promise<AgentRunOutcome> {
    this.requests.push(request);
    const result = await this.script(request);
    return { ended: 'completed', durationMs: 5, modelCalls: 1, skillCalls: 1, ...result };
  }
}

function skillContext(request: AgentRunRequest) {
  return { runId: 'run-' + request.agent, agentName: request.agent, context: request.context };
}

function item(category: string, id = category) {
  return {
    id, category, title: 'Module A', description: 'Exports `a` from module A.',
    evidence: [{ file: 'a.ts', startLine: 2, endLine: 2, snippet: 'export const a = b;' }],
  };
}

function submit(request: AgentRunRequest, items: unknown[], relations: unknown[] = []) {
  return submitKnowledge.execute({ items, relations }, skillContext(request));
}

async function analyze(runner: ScriptedRunner, settings = {}, dir = project) {
  process.env.IP = '127.0.0.1';
  const { store, service, hub, dataDir } = setup(settings, runner);
  const created = await service.create(dir);
  const events = watch(hub, created.id);
  const settled = await waitUntilSettled(store, created.id);
  const report = await store.getReport(created.id);
  assert.ok(report);
  assert.equal(settled.status, 'done');
  return { store, service, hub, events, settled, report, dataDir };
}

test('the 11 sections settle, with static references and reasons for empty sections', async () => {
  const { report, settled } = await analyze(new ScriptedRunner());
  assert.equal(Object.keys(report.sections).length, 11);
  assert.deepEqual(Object.keys(report.sections), CONTEXT_SECTION_KEYS);
  assert.ok(report.technicalRef?.stackClaimIds?.length);
  assert.equal(settled.knowledgeCount, report.knowledge.length);
  assert.ok(Object.values(report.sections).every((section) => section.status === 'unavailable' && section.reason));
});

test('no configured model skips both inference stages and explains empty model sections', async () => {
  const runner = new ScriptedRunner(undefined, false);
  const { report, settled } = await analyze(runner);
  assert.equal(runner.requests.length, 0);
  for (const key of ['domains', 'knowledge']) {
    const stage = settled.progress?.find((stage) => stage.key === key);
    assert.equal(stage?.state, 'skipped');
    assert.match(stage?.detail ?? '', /no model/i);
  }
  assert.equal(report.sections.overview.status, 'unavailable');
  assert.match(report.sections.overview.reason ?? '', /no model/i);
  assert.doesNotMatch(report.sections.evolution.reason ?? '', /no model/i);
});

test('domains run first and inform the remaining six tasks, at most three at a time', async () => {
  let active = 0;
  let peak = 0;
  const runner = new ScriptedRunner(async (request) => {
    if (request.input.startsWith('Write the domain part')) {
      await submit(request, [{ ...item('domain'), domain: 'Accounts' }]);
    } else if (request.agent !== 'translator') {
      peak = Math.max(peak, ++active);
      await new Promise<void>((resolve) => setImmediate(resolve));
      active--;
    }
  });
  const { report } = await analyze(runner);
  const tasks = runner.requests.filter((request) => request.agent !== 'translator');
  assert.equal(tasks.length, 7);
  assert.equal(tasks[0].agent, 'domain-analyzer');
  assert.ok(tasks.slice(1).every((request) => request.input.includes('dom-domain "Accounts"')));
  assert.equal(peak, 3);
  assert.deepEqual(report.sections.domainMap.knowledgeIds, ['dom-domain']);
});

test('checked items reach their sections with evidence and replayable trace ids', async () => {
  const { report, store } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent !== 'project-analyzer') return;
    await submit(request, [item('overview'), item('onboarding')]);
    return {
      runId: skillContext(request).runId,
      record: { agentName: request.agent, steps: [{ type: 'plan' }], input: request.input },
    };
  }));
  assert.deepEqual(report.sections.overview.knowledgeIds, ['proj-overview']);
  assert.deepEqual(report.sections.onboarding.knowledgeIds, ['proj-onboarding']);
  assert.equal(report.stats.knowledge.inferred, 2);
  const knowledge = report.knowledge[0];
  assert.equal(knowledge.status, 'inferred');
  assert.equal(knowledge.evidence[0].snippet, 'export const a = b;');
  assert.equal(knowledge.runId, 'run-project-analyzer');
  assert.equal((await store.getRun(report.id, knowledge.runId))?.steps.length, 1);
});

test('invalid evidence and inferred facts marked verified are rejected and counted once', async () => {
  const { report, settled } = await analyze(new ScriptedRunner(async (request) => {
    if (!request.input.startsWith('Write the rules part')) return;
    await submit(request, [
      { ...item('business_rule', 'bad'), evidence: [{ ...item('business_rule').evidence[0], snippet: 'fabricated text' }] },
      { ...item('business_rule', 'wrong'), status: 'verified' },
    ]);
  }));
  assert.equal(report.sections.rules.status, 'unavailable');
  assert.equal(report.knowledge.length, 0);
  assert.equal(report.stats.rejected, 2);
  assert.equal(settled.claims?.rejected, 2);
  assert.match(JSON.stringify(report.rejected), /snippet does not match/);
});

test('relations link real endpoints across tasks, dropping dangling and self references', async () => {
  const { report } = await analyze(new ScriptedRunner(async (request) => {
    if (request.input.startsWith('Write the domain part')) await submit(request, [item('domain')]);
    if (request.input.startsWith('Write the rules part')) {
      const edge = { type: 'belongs_to', fromId: 'limit', toId: 'dom-domain' };
      await submit(request, [item('business_rule', 'limit')], [
        { ...edge, id: 'good' }, { ...edge, id: 'missing', toId: 'none' }, { ...edge, id: 'self', toId: 'limit' },
      ]);
    }
  }));
  assert.deepEqual(report.relations.map((r) => [r.fromId, r.toId]), [['rule-limit', 'dom-domain']]);
  assert.deepEqual(report.sections.rules.relationIds, ['rule-good']);
  assert.deepEqual(report.sections.domainMap.relationIds, ['rule-good']);
});

test('a timeout keeps accepted items and explains only the unfinished section', async () => {
  const { report } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent !== 'project-analyzer') return;
    await submit(request, [item('overview')]);
    return { ended: 'timeout', durationMs: 120_000 };
  }));
  assert.equal(report.sections.overview.status, 'ready');
  assert.equal(report.sections.onboarding.status, 'failed');
  assert.match(report.sections.onboarding.reason ?? '', /2 minutes/);
});

test('a thrown model error affects only its task, with credentials redacted', async () => {
  const { report, settled } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent === 'project-analyzer') throw new Error('unavailable sk-secretToken');
    if (request.agent === 'decision-analyzer') await submit(request, [item('decision')]);
  }));
  assert.equal(report.sections.overview.status, 'failed');
  assert.match(report.sections.overview.reason ?? '', /unavailable/);
  assert.doesNotMatch(JSON.stringify(report), /secretToken/);
  assert.equal(report.sections.decisions.status, 'ready');
  assert.equal(settled.progress?.find((stage) => stage.key === 'knowledge')?.state, 'failed');
});

test('configured reading and timeout limits reach the skill and runner', async () => {
  let read: unknown;
  const runner = new ScriptedRunner(async (request) => {
    if (request.agent === 'project-analyzer') read = await readFile.execute({ path: 'a.ts' }, skillContext(request));
  });
  await analyze(runner, { agents: { timeoutMs: 500, reading: { maxLines: 1 } } });
  assert.equal((read as { endLine: number }).endLine, 1);
  assert.ok(runner.requests.every((request) => request.timeoutMs === 500));
});

test('each stage emits progress and completes, activity contains counts and names only', async () => {
  const activity = { modelCalls: 1, skillCalls: 2, action: 'read-file a.ts' };
  const { events, settled, hub } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent === 'project-analyzer') request.onProgress?.(activity);
  }));
  const keys = ['fetch', 'scan', 'collect', 'domains', 'knowledge', 'evidence', 'graph', 'report', 'assemble'];
  assert.deepEqual(settled.progress?.map((stage) => stage.key), keys);
  assert.ok(settled.progress?.every((stage) => stage.state === 'done' && stage.startedAt && stage.endedAt));
  assert.deepEqual(stageLine(events).filter((line) => line !== 'fetch:running'), [
    'fetch:done', ...keys.slice(1).flatMap((key) => [key + ':running', key + ':done']), 'done:done',
  ]);
  assert.deepEqual(events.filter((event) => event.event === 'delta'), [
    { event: 'delta', data: { stage: 'knowledge', ...activity } },
  ]);
  assert.equal(hub.snapshot(settled.id), undefined);
});

test('a later analysis keeps missing categories and marks vanished evidence stale', async () => {
  const dir = await fs.mkdtemp(path.join(tmp, 'prior-'));
  await fs.copyFile(path.join(project, 'a.ts'), path.join(dir, 'a.ts'));
  const runner = new ScriptedRunner(async (request) => {
    if (request.agent === 'project-analyzer') await submit(request, [item('overview')]);
  });
  const { service, store, settled } = await analyze(runner, {}, dir);
  runner.ready = false;
  await fs.rename(path.join(dir, 'a.ts'), path.join(dir, 'renamed.ts'));
  const next = await service.create(dir);
  assert.equal(next.priorAnalysisId, settled.id);
  await waitUntilSettled(store, next.id);
  const report = await store.getReport(next.id);
  assert.equal(report?.sections.overview.status, 'ready');
  assert.equal(report?.knowledge[0].status, 'stale');
  assert.equal(report?.stats.byStatus.stale, 1);
  assert.equal((await store.getReport(settled.id))?.knowledge[0].status, 'inferred');
});

async function cancelDuring(agent: string) {
  process.env.IP = '127.0.0.1';
  const dir = await fs.mkdtemp(path.join(tmp, 'cancel-'));
  await fs.writeFile(path.join(dir, 'README.md'), '# Test project\n');
  const runner = new ScriptedRunner(async (request) => {
    if (request.agent === agent) service.cancel(String(request.context.analysisId));
  });
  const { service, store, hub } = setup({}, runner);
  const created = await service.create(dir);
  const events = watch(hub, created.id);
  const settled = await waitUntilSettled(store, created.id);
  const report = await store.getReport(created.id);
  assert.ok(report);
  assert.equal(service.cancel(created.id), false);
  return { runner, events, settled, report };
}

test('cancel closes the session, stops pending stages and retains completed static evidence', async () => {
  const { runner, events, settled, report } = await cancelDuring('domain-analyzer');
  assert.equal(settled.status, 'cancelled');
  assert.equal(runner.requests.length, 1);
  assert.equal(runner.requests[0].signal?.aborted, true);
  assert.throws(() => sessionOf({ context: runContextFor(settled.id) }), /only works during/);
  assert.ok(settled.progress?.slice(3).every((stage) => stage.state === 'stopped'));
  assert.equal(stageLine(events).at(-1), 'done:cancelled');
  assert.equal(report.sections.conventions.status, 'ready');
  assert.equal(report.sections.conventions.knowledgeIds.length, 1);
  assert.ok(Object.values(report.sections).every((section) => section.status !== 'pending'));
  assert.match(report.sections.rules.reason ?? '', /stopped|cancelled/i);
});

test('cancellation in the final translation batch cannot finish as done', async () => {
  const { settled, report } = await cancelDuring('translator');
  assert.equal(settled.status, 'cancelled');
  assert.equal(settled.progress?.at(-1)?.state, 'stopped');
  assert.equal(report.sections.conventions.status, 'ready');
});

test('a partial report exposes conventions while the model is running', async () => {
  process.env.IP = '127.0.0.1';
  const dir = await fs.mkdtemp(path.join(tmp, 'partial-'));
  await fs.writeFile(path.join(dir, 'README.md'), '# Project conventions\n');
  let status: string | undefined;
  const runner = new ScriptedRunner(async (request) => {
    if (request.agent === 'project-analyzer') {
      status = (await store.getReport(String(request.context.analysisId)))?.sections.conventions.status;
    }
  });
  const { service, store } = setup({}, runner);
  const created = await service.create(dir);
  await waitUntilSettled(store, created.id);
  assert.equal(status, 'ready');
});

async function translateItems(request: AgentRunRequest) {
  const items = JSON.parse(request.input.split('\n\n')[1]) as { id: string; label?: string; text: string }[];
  await submitTranslations.execute({
    items: items.map(({ id, label, text }) => ({ id, label: label && '译·' + label, text: '译文·' + text })),
  }, skillContext(request));
}

test('translation adds knowledge, relation notes and domain names without replacing evidence', async () => {
  const { report } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent === 'translator') return translateItems(request);
    if (request.agent === 'project-analyzer') {
      await submit(request, [{ ...item('overview'), domain: 'Accounts' }, item('onboarding')], [
        { id: 'next', type: 'related_to', fromId: 'overview', toId: 'onboarding', note: 'Next part' },
      ]);
    }
  }));
  assert.equal(report.translations?.zh?.knowledge['proj-overview'].title, '译·Module A');
  assert.equal(report.translations?.zh?.relations['proj-next'], '译文·Next part');
  assert.equal(report.translations?.zh?.domains.Accounts, '译文·Accounts');
  assert.equal(report.knowledge[0].description, item('overview').description);
  assert.deepEqual(report.sections.overview.knowledgeIds, ['proj-overview']);
});

test('invalid translations and submissions from non-translators are refused', async () => {
  const translation = { items: [{ id: 'k:proj-overview', text: '缺少代码', label: '概要' }] };
  let answer: unknown;
  const { report } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent === 'project-analyzer') {
      answer = await submitTranslations.execute(translation, skillContext(request));
      await submit(request, [item('overview')]);
    }
    if (request.agent === 'translator') await submitTranslations.execute(translation, skillContext(request));
  }));
  assert.ok((answer as { error?: string }).error);
  assert.equal(report.translations, undefined);
  assert.equal(report.knowledge[0].description, item('overview').description);
});

test('failed translation can be retried once, even with simultaneous requests', async () => {
  let translations = 0;
  const { service, store, report } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent === 'project-analyzer') await submit(request, [item('overview')]);
    if (request.agent === 'translator') {
      if (++translations === 1) return { ended: 'error', error: 'offline' };
      await translateItems(request);
    }
  }));
  assert.equal(report.translations, undefined);
  const [first, duplicate] = await Promise.all([service.translate(report.id), service.translate(report.id)]);
  assert.equal(duplicate, null);
  assert.equal(first?.translated, 1);
  assert.equal((await service.translate(report.id))?.translated, 0);
  assert.equal(translations, 2);
  const updated = await store.getReport(report.id);
  assert.deepEqual(updated?.knowledge, report.knowledge);
  assert.match(updated?.translations?.zh?.knowledge['proj-overview'].description ?? '', /译文/);
});

test('knowledge citations respect configured line and non-blank quote limits', async () => {
  const { report } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent !== 'project-analyzer') return;
    const base = item('overview');
    await submit(request, [
      { ...base, id: 'long', evidence: [{ ...base.evidence[0], startLine: 1 }] },
      { ...base, id: 'short', evidence: [{ ...base.evidence[0], snippet: 'export const' }] },
      { ...base, id: 'valid' },
    ]);
  }), { agents: { evidence: { maxLines: 1, minQuoteChars: 12 } } });
  assert.deepEqual(report.sections.overview.knowledgeIds, ['proj-valid']);
  assert.equal(report.stats.rejected, 2);
});

test('a rejected knowledge id cannot bypass the configured retry limit', async () => {
  const { report } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent !== 'project-analyzer') return;
    const base = item('overview');
    await submit(request, [{ ...base, evidence: [] }]);
    await submit(request, [base, item('overview', 'other')]);
  }), { agents: { submissions: { maxAttempts: 1 } } });
  assert.deepEqual(report.sections.overview.knowledgeIds, ['proj-other']);
  assert.equal(report.stats.rejected, 2);
});

test('a translator cannot write knowledge and the session is closed after success', async () => {
  let answer: unknown;
  const { report } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent === 'project-analyzer') {
      answer = await submit({ ...request, agent: 'translator' }, [item('overview')]);
    }
  }));
  assert.ok((answer as { error?: string }).error);
  assert.deepEqual(report.knowledge, []);
  assert.throws(() => sessionOf({ context: runContextFor(report.id) }), /only works during/);
});

test('a failed domain task cannot block the later module task of the same agent', async () => {
  const { report, settled } = await analyze(new ScriptedRunner(async (request) => {
    if (request.input.startsWith('Write the domain part')) return { ended: 'error', error: 'offline' };
    if (request.input.startsWith('Write the module part')) await submit(request, [item('module')]);
  }));
  assert.match(report.sections.domainMap.reason ?? '', /offline/);
  assert.deepEqual(report.sections.modules.knowledgeIds, ['dom-module']);
  assert.equal(settled.progress?.find((stage) => stage.key === 'domains')?.state, 'failed');
  assert.equal(settled.progress?.find((stage) => stage.key === 'knowledge')?.state, 'done');
});

test('parallel tasks of the rule agent do not duplicate scenarios, data, interfaces or links', async () => {
  const { report } = await analyze(new ScriptedRunner(async (request) => {
    if (request.input.startsWith('Write the scenarios')) await submit(request, [item('business_scenario')]);
    if (request.input.startsWith('Write the data')) {
      await submit(request, [item('data_entity'), item('api')], [
        { id: 'uses', type: 'depends_on', fromId: 'api', toId: 'data_entity' },
      ]);
    }
  }));
  assert.deepEqual(report.sections.scenarios.knowledgeIds, ['rule-business_scenario']);
  assert.deepEqual(report.sections.dataApi.knowledgeIds.sort(), ['rule-api', 'rule-data_entity']);
  assert.deepEqual(report.sections.dataApi.relationIds, ['rule-uses']);
  assert.equal(report.stats.knowledge.inferred, 3);
});

test('a run cut short without a run id can still be replayed', async () => {
  const { report, store, dataDir } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent !== 'project-analyzer') return;
    return { ended: 'max-iterations', record: { agentName: request.agent, input: request.input, steps: [] } };
  }));
  assert.match(report.sections.overview.reason ?? '', /used up its steps/);
  const [file] = await fs.readdir(path.join(dataDir, 'analyses', report.id, 'runs'));
  assert.match(file, /^cut-.+\.json$/);
  assert.equal((await store.getRun(report.id, file.slice(0, -5)))?.agentName, 'project-analyzer');
});

test('a report cannot be translated during analysis', async () => {
  process.env.IP = '127.0.0.1';
  let result: unknown;
  const runner = new ScriptedRunner(async (request) => {
    if (request.agent === 'project-analyzer') result = await service.translate(String(request.context.analysisId));
  });
  const { service, store } = setup({}, runner);
  const created = await service.create(project);
  await waitUntilSettled(store, created.id);
  assert.equal(result, null);
});

test('new reports replace the same category without duplicating earlier knowledge', async () => {
  let id = 'first';
  const { service, store, report } = await analyze(new ScriptedRunner(async (request) => {
    if (request.agent === 'project-analyzer') await submit(request, [item('overview', id)]);
  }));
  id = 'second';
  const next = await service.create(project);
  await waitUntilSettled(store, next.id);
  assert.deepEqual((await store.getReport(next.id))?.sections.overview.knowledgeIds, ['proj-second']);
  assert.deepEqual(report.sections.overview.knowledgeIds, ['proj-first']);
});
