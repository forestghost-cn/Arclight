import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiKeysService, CreateApiKeyDto } from './api-keys.service';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';

@Controller('api-keys')
@Roles('admin')
export class ApiKeysController {
  constructor(private readonly apiKeys: ApiKeysService) {}

  @Get()
  list() {
    return this.apiKeys.list();
  }

  @Get('permissions')
  permissions() {
    return this.apiKeys.permissionCatalog();
  }

  @Post()
  create(@Body() dto: CreateApiKeyDto, @CurrentUser() user: AuthUser) {
    return this.apiKeys.create(dto, user);
  }

  @Delete(':id')
  revoke(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.apiKeys.revoke(id, user);
  }
}
