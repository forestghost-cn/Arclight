import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Put, Res } from '@nestjs/common';
import { IsObject } from 'class-validator';
import type { Response } from 'express';
import { PluginsService, SetPluginEnabledDto } from './plugins.service';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';

class PluginConfigDto {
  @IsObject()
  values!: Record<string, string>;
}

@Controller('plugins')
export class PluginsController {
  constructor(private readonly plugins: PluginsService) {}

  @Get()
  list() {
    return this.plugins.list();
  }

  /** Navigation entries contributed by enabled plugins. */
  @Get('navigation')
  navigation() {
    return this.plugins.navigation();
  }

  @Get(':key/config')
  getConfig(@Param('key') key: string) {
    return this.plugins.getConfig(key);
  }

  @Put(':key/config')
  @Roles('admin')
  setConfig(
    @Param('key') key: string,
    @Body() dto: PluginConfigDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.plugins.setConfig(key, dto.values, user);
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

  @Post('csv-export/jobs')
  @Roles('admin')
  createExport(@CurrentUser() user: AuthUser) {
    return this.plugins.enqueueOrdersExport(user);
  }

  @Get('csv-export/jobs')
  listExports() {
    return this.plugins.listExports();
  }

  @Get('csv-export/jobs/:id/download')
  async downloadExport(
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.plugins.readExport(id);
    res.setHeader('Content-Type', file.content_type);
    res.setHeader('Content-Disposition', `attachment; filename="${file.name}"`);
    return file.content;
  }
}
