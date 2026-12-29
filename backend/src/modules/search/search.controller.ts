import { Controller, Get, Inject, Query } from '@nestjs/common';
import { globalSearchQuerySchema, type GlobalSearchQuery } from '@erp/shared';
import type { AuthUser } from '../../common/auth.types.js';
import { CurrentUser } from '../../common/decorators.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { SearchService } from './search.service.js';

@Controller('search')
export class SearchController {
  constructor(@Inject(SearchService) private readonly searchService: SearchService) {}

  @Get()
  async search(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(globalSearchQuerySchema)) query: GlobalSearchQuery,
  ) {
    return { data: await this.searchService.search(user, query) };
  }
}
