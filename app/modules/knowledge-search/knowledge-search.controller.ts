import { Controller, Get, Param, Query } from '@nestjs/common';
import { BaseController } from '@fsiaonma/elpis/nest';
import { KnowledgeSearchService } from './knowledge-search.service';

@Controller('api/proj/knowledge')
export class KnowledgeSearchController extends BaseController {
  constructor(private readonly knowledgeSearch: KnowledgeSearchService) {
    super();
  }

  @Get(':analysisId/search')
  async searchKnowledge(@Param('analysisId') analysisId: string, @Query('q') q?: string, @Query('limit') limitRaw?: string) {
    const query = q?.trim() ?? '';
    if (!query) {
      return this.fail('Query parameter q is required.', 400);
    }
    const limit = Math.min(50, Math.max(1, Number(limitRaw) || 20));
    const items = await this.knowledgeSearch.search(analysisId, query, limit);
    return this.success(items);
  }
}