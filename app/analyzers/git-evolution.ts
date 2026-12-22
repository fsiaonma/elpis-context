import { realpath } from 'fs/promises';
import type { KnowledgeItem } from '../context/knowledge-types';
import { gitText, runGit } from '../repo/git';
import type { SnapshotReader } from '../repo/snapshot-reader';

const MAX_COMMITS = 25;

/** Read only history belonging to this snapshot, never that of a parent checkout. */
export async function extractGitEvolution(
  workDir: string,
  snapshot: SnapshotReader,
  _analysisId: string,
  language: 'en' | 'zh' = 'en',
  signal?: AbortSignal,
): Promise<KnowledgeItem[]> {
  const commit = snapshot.manifest.commit;
  if (!commit) return [];
  const now = new Date().toISOString();
  const options = { cwd: workDir, signal, timeoutMs: 10_000, maxStdoutBytes: 2 * 1024 * 1024 };
  try {
    const root = await gitText(['rev-parse', '--show-toplevel'], options);
    if (await realpath(root) !== await realpath(workDir)) return [];
    const stdout = await gitText(
      ['log', '--no-show-signature', '--no-notes', `--max-count=${MAX_COMMITS}`, '--format=%H%x00%s%x00%an%x00%as', commit, '--'],
      options,
    );
    const items: KnowledgeItem[] = [];
    for (const line of stdout.split('\n')) {
      const [hash, subject, author, date] = line.split('\0');
      if (!hash || !subject) continue;
      const names = await runGit(
        ['show', '--no-show-signature', '--no-notes', '--no-ext-diff', '--no-textconv', '--format=', '--name-only', '-z', hash, '--'],
        { ...options, maxStdoutBytes: 512 * 1024 },
      );
      const touched = names.toString('utf8').split('\0').find((name) => (snapshot.file(name)?.lines ?? 0) > 0);
      if (!touched) continue;
      const [snippet] = await snapshot.readLines(touched);
      items.push({
        id: `evo-commit-${hash.slice(0, 10)}`,
        title: subject.slice(0, 120),
        category: 'evolution',
        description:
          language === 'zh'
            ? `提交 \`${hash.slice(0, 7)}\`，作者 ${author ?? '未知'}，日期 ${date ?? '未知'}：${subject}。它改动了下面引用的文件；提交说明本身不算已验证的事实，实际影响要看这次提交的改动。`
            : `Commit \`${hash.slice(0, 7)}\` by ${author ?? 'unknown'} on ${date ?? 'unknown'}: ${subject}. It touched the file cited below; a commit message alone is not a verified fact, so read the change for its real effect.`,
        sourceType: 'static',
        sources: ['git-history'],
        evidence: [
          {
            file: touched,
            startLine: 1,
            endLine: 1,
            snippet,
            commit: hash,
            sourceType: 'static',
          },
        ],
        confidence: 0.75,
        status: 'needs_review',
        createdAt: now,
        updatedAt: now,
      });
    }
    return items;
  } catch {
    signal?.throwIfAborted();
    return [];
  }
}