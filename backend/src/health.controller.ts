import { Controller, Get } from '@nestjs/common';
import { Public } from './common/decorators.js';

@Controller()
export class HealthController {
  @Public()
  @Get()
  root() {
    return {
      status: 'ok',
      service: 'erp-backend',
      health: '/health',
      apiBase: '/api/v1',
    };
  }

  @Public()
  @Get('health')
  health() {
    return { status: 'ok', service: 'erp-backend' };
  }
}
