import { Controller, Get, Inject } from '@nestjs/common';
import type { FxRates } from '@erp/shared';
import { FxService } from './common/infra/fx.service.js';
import { Public } from './common/security/decorators.js';

@Controller('fx-rates')
export class FxController {
  constructor(@Inject(FxService) private readonly fxService: FxService) {}

  @Public()
  @Get()
  async getRates(): Promise<{ data: FxRates }> {
    return { data: await this.fxService.getRates() };
  }
}
