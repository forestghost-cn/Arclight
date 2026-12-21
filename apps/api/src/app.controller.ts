import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DbService } from './db/db.service';
import { Public } from './common/decorators';

@Controller()
export class AppController {
  constructor(private readonly db: DbService) {}

  /**
   * Public liveness probe. Detailed diagnostics live behind
   * `GET /api/system/status`, which requires an administrator session.
   */
  @Public()
  @Get('health')
  async health(): Promise<{ status: string; timestamp: string }> {
    if (!(await this.db.ping())) {
      throw new ServiceUnavailableException({ status: 'degraded', database: 'unavailable' });
    }
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}
