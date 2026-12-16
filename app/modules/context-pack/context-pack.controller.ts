import { Body, Controller, Param, Post } from '@nestjs/common';
import { BaseController } from '@fsiaonma/elpis/nest';
import { ContextPackService } from './context-pack.service';

@Controller('api/proj/context-pack')
export class ContextPackController extends BaseController {
  constructor(private readonly packs: ContextPackService) {
    super();
  }

  @Post(':analysisId')
  async create(
    @Param('analysisId') analysisId: string,
    @Body() body: { task?: string; maxItems?: number; maxChars?: number },
  ) {
    const task = body.task?.trim();
    if (!task) {
      return this.fail('Task description is required.', 400);
    }
    try {
      const pack = await this.packs.build(analysisId, {
        task,
        maxItems: body.maxItems,
        maxChars: body.maxChars,
      });
      return this.success(pack);
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : 'Failed to build context pack.', 404);
    }
  }
}