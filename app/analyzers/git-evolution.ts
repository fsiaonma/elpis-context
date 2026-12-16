import { execFile } from 'child_process';
import { realpath } from 'fs/promises';
import * as path from 'path';
import { promisify } from 'util';
import type { KnowledgeItem } from '../context/knowledge-types';
import type { SnapshotReader } from '../repo/snapshot-reader';

const exec = promisify(execFile);

const MAX_COMMITS = 25;

async function firstChangedFile(snapshotDir: string, hash: string): Promise<string | undefined> {
  try {
    const { stdout } = await exec('git', ['show', '--pretty=format:', '--name-only', hash], {
      cwd: snapshotDir,
      maxBuffer: 512 * 1024,
    });
    return stdout
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.length > 0 && !line.includes('..'));
  } catch {
    return undefined;
  }
}

/**
 * True when `snapshotDir` holds a git repository of its own. A snapshot without
 * one may lie inside another repository (this tool's own checkout): `git log`
 * would then report that repository's commits as the history of the analysed one.
 */
async function hasOwnHistory(snapshotDir: string): Promise<boolean> {
  try {
    const { stdout } = await exec('git', ['rev-parse', '--show-toplevel'], { cwd: snapshotDir });
    const top = await realpath(stdout.trim());
    const own = await realpath(snapshotDir);
    return top === own || top.startsWith(own + path.sep);
  } catch {
    return false;
  }
}

/** Git history summaries with evidence tied to a file touched in each commit. */
export async function extractGitEvolution(
  snapshotDir: string,
  snapshot: SnapshotReader,
  analysisId: string,
  language: 'en' | 'zh' = 'en',
): Promise<KnowledgeItem[]> {
  const now = new Date().toISOString();
  const prefix = `evo-${analysisId.slice(0, 8)}`;
  if (!(await hasOwnHistory(snapshotDir))) {
    return [];
  }
  try {
    const { stdout } = await exec(
      'git',
      ['log', `--max-count=${MAX_COMMITS}`, '--pretty=format:%H|%s|%an|%ad', '--date=short'],
      { cwd: snapshotDir, maxBuffer: 2 * 1024 * 1024 },
    );
    const items: KnowledgeItem[] = [];
    let index = 0;
    for (const line of stdout.split('\n').filter(Boolean)) {
      const [hash, subject, author, date] = line.split('|');
      if (!hash || !subject) {
        continue;
      }
      const touched = await firstChangedFile(snapshotDir, hash);
      if (!touched || !snapshot.file(touched)) {
        continue;
      }
      index += 1;
      const lines = await snapshot.readLines(touched);
      const snippet = lines[0] ?? subject;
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
    return [];
  }
}