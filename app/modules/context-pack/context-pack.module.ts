import { Module } from '@nestjs/common';
import { AnalysisModule } from '../analysis/analysis.module';
import { ContextPackController } from './context-pack.controller';
import { ContextPackService } from './context-pack.service';

@Module({
  imports: [AnalysisModule],
  controllers: [ContextPackController],
  providers: [ContextPackService],
  exports: [ContextPackService],
})
export class ContextPackModule {}