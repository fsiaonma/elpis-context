import { Module } from '@nestjs/common';
import { AnalysisModule } from '../analysis/analysis.module';
import { KnowledgeSearchController } from './knowledge-search.controller';
import { KnowledgeSearchService } from './knowledge-search.service';

@Module({
  imports: [AnalysisModule],
  controllers: [KnowledgeSearchController],
  providers: [KnowledgeSearchService],
})
export class KnowledgeSearchModule {}