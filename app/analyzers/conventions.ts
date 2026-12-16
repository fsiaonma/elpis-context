import type { KnowledgeItem } from '../context/knowledge-types';
import type { SnapshotReader } from '../repo/snapshot-reader';

const CONVENTION_FILES = [
  'README.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  '.editorconfig',
  '.prettierrc',
  '.prettierrc.json',
  'prettier.config.js',
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.cjs',
  'eslint.config.js',
  'tsconfig.json',
  'docs/adr',
  'doc/adr',
  'architecture',
];

export async function extractConventionHints(
  snapshot: SnapshotReader,
  analysisId: string,
  language: 'en' | 'zh' = 'en',
): Promise<KnowledgeItem[]> {
  const now = new Date().toISOString();
  // The same file gets the same id in every analysis, so that a later one replaces it instead of adding a copy.
  const prefix = 'conv';
  const items: KnowledgeItem[] = [];
  for (const path of CONVENTION_FILES) {
    if (snapshot.file(path)) {
      const allLines = await snapshot.readLines(path);
      const end = Math.min(30, allLines.length);
      const snippet = allLines.slice(0, 8).join('\n');
      items.push({
        id: `${prefix}-${path.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
        title: language === 'zh' ? `工程约定文件：${path}` : `Engineering artifact: ${path}`,
        category: 'convention',
        description:
          language === 'zh'
            ? `仓库在 \`${path}\` 里写明了工程约定或约束。修改目录结构、代码格式或架构之前，先读这个文件。`
            : `The repository states engineering conventions or constraints in \`${path}\`. Read this file before changing structure, formatting or architecture.`,
        sourceType: 'documented',
        sources: [path],
        evidence: [{ file: path, startLine: 1, endLine: end, snippet, sourceType: 'documented' }],
        confidence: 0.95,
        status: 'verified',
        createdAt: now,
        updatedAt: now,
      });
    }
  }
  return items;
}