import { Injectable } from '@nestjs/common';
import type { ContextReport, KnowledgeItem } from '../../context/knowledge-types';
import { AnalysisStore } from '../analysis/analysis.store';

export interface ContextPackOptions {
  task: string;
  maxItems?: number;
  maxChars?: number;
}

export interface ContextPackResult {
  task: string;
  items: KnowledgeItem[];
  markdown: string;
  json: { task: string; items: KnowledgeItem[] };
  truncated: boolean;
}

function scoreItem(item: KnowledgeItem, tokens: string[]): number {
  const hay = `${item.title} ${item.description} ${item.domain ?? ''} ${(item.entities ?? []).join(' ')}`.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (hay.includes(token)) {
      score += 1;
    }
  }
  return score;
}

@Injectable()
export class ContextPackService {
  constructor(private readonly store: AnalysisStore) {}

  async build(analysisId: string, options: ContextPackOptions): Promise<ContextPackResult> {
    const report = await this.store.getReport(analysisId);
    if (!report) {
      throw new Error('Report not found');
    }
    return this.buildFromReport(report, options);
  }

  buildFromReport(report: ContextReport, options: ContextPackOptions): ContextPackResult {
    const maxItems = options.maxItems ?? 24;
    const maxChars = options.maxChars ?? 24_000;
    const tokens = options.task
      .toLowerCase()
      .split(/\W+/)
      .filter((t) => t.length > 2);

    const ranked = [...report.knowledge]
      .map((item) => ({ item, score: scoreItem(item, tokens) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || b.item.confidence - a.item.confidence);

    const selected: KnowledgeItem[] = [];
    let chars = 0;
    let truncated = false;
    for (const entry of ranked) {
      if (selected.length >= maxItems) {
        truncated = true;
        break;
      }
      const size = entry.item.description.length + entry.item.title.length;
      if (chars + size > maxChars) {
        truncated = true;
        break;
      }
      selected.push(entry.item);
      chars += size;
    }

    const markdown = this.toMarkdown(options.task, selected);
    return {
      task: options.task,
      items: selected,
      markdown,
      json: { task: options.task, items: selected },
      truncated,
    };
  }

  private toMarkdown(task: string, items: KnowledgeItem[]): string {
    const lines = [`# Context Pack`, ``, `Task: ${task}`, ``];
    for (const item of items) {
      lines.push(`## ${item.title}`, ``, `- Category: ${item.category}`, `- Status: ${item.status}`, `- Confidence: ${item.confidence}`, ``, item.description, ``);
      if (item.evidence[0]) {
        const ev = item.evidence[0];
        lines.push(`Evidence: \`${ev.file}${ev.startLine ? `:${ev.startLine}-${ev.endLine}` : ''}\``, ``);
      }
    }
    return lines.join('\n');
  }
}