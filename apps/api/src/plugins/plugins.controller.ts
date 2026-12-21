import { Body, Controller, Get, Param, Patch, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PluginsService, SetPluginEnabledDto } from './plugins.service';
import { Roles } from '../common/decorators';

@Controller('plugins')
export class PluginsController {
  constructor(private readonly plugins: PluginsService) {}

  @Get()
  list() {
    return this.plugins.list();
  }

  @Post(':key/install')
  @Roles('admin')
  install(@Param('key') key: string) {
    return this.plugins.install(key);
  }

  @Post(':key/uninstall')
  @Roles('admin')
  uninstall(@Param('key') key: string) {
    return this.plugins.uninstall(key);
  }

  @Patch(':key')
  @Roles('admin')
  setEnabled(@Param('key') key: string, @Body() dto: SetPluginEnabledDto) {
    return this.plugins.setEnabled(key, dto.enabled);
  }

  @Get('csv-export/orders.csv')
  @Roles('admin')
  async exportOrders(@Res({ passthrough: true }) res: Response) {
    const csv = await this.plugins.exportOrdersCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="orders.csv"');
    return csv;
  }
}
