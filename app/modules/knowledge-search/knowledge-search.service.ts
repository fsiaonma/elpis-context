import { Injectable } from '@nestjs/common';
import type { KnowledgeItem } from '../../context/knowledge-types';
import { AnalysisStore } from '../analysis/analysis.store';

@Injectable()
export class KnowledgeSearchService {
  constructor(private readonly store: AnalysisStore) {}

  async search(analysisId: string, query: string, limit = 20): Promise<KnowledgeItem[]> {
    const report = await this.store.getReport(analysisId);
    if (!report) {
      return [];
    }
    const tokens = query.toLowerCase().split(/\W+/).filter((t) => t.length > 1);
    const scored = report.knowledge
      .map((item) => {
        const hay = `${item.title} ${item.description}`.toLowerCase();
        const score = tokens.reduce((acc, token) => (hay.includes(token) ? acc + 1 : acc), 0);
        return { item, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((entry) => entry.item);
  }
}