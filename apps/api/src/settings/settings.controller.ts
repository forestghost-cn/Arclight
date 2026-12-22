import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { SettingsService } from './settings.service';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';

class CreateAdminDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  firstName!: string;

  @IsString()
  @IsNotEmpty()
  lastName!: string;

  @IsIn(['superadmin', 'admin', 'viewer'])
  role!: string;

  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  password!: string;
}

class UpdateAdminDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  firstName?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  lastName?: string;

  @IsOptional()
  @IsIn(['superadmin', 'admin', 'viewer'])
  role?: string;

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: string;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  password?: string;
}

class UpdateChannelDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  defaultLanguage?: string;

  @IsOptional()
  @IsBoolean()
  taxIncluded?: boolean;

  @IsOptional()
  @IsString()
  supportEmail?: string;

  @IsOptional()
  @IsString()
  description?: string;
}

class UpdateGlobalSettingsDto {
  @IsOptional()
  @IsString()
  storeName?: string;

  @IsOptional()
  @IsString()
  storeDescription?: string;

  @IsOptional()
  @IsString()
  supportEmail?: string;

  @IsOptional()
  @IsString()
  supportPhone?: string;

  @IsOptional()
  @IsString()
  defaultCurrency?: string;

  @IsOptional()
  @IsString()
  defaultLanguage?: string;

  @IsOptional()
  @IsString()
  orderCodePrefix?: string;

  @IsOptional()
  @IsString()
  trackInventory?: string;

  @IsOptional()
  @IsString()
  outOfStockThreshold?: string;

  @IsOptional()
  @IsString()
  allowBackorder?: string;
}

@Controller()
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('users')
  @Roles('admin')
  listUsers() {
    return this.settings.listUsers();
  }

  @Post('users')
  @Roles('superadmin')
  createUser(@Body() dto: CreateAdminDto) {
    return this.settings.createUser(dto);
  }

  @Patch('users/:id')
  @Roles('superadmin')
  updateUser(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateAdminDto) {
    return this.settings.updateUser(id, dto);
  }

  @Delete('users/:id')
  @Roles('superadmin')
  deleteUser(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.settings.deleteUser(id, user);
  }

  @Get('roles')
  roles() {
    return this.settings.roles();
  }

  @Get('channels')
  listChannels() {
    return this.settings.listChannels();
  }

  @Patch('channels/:id')
  @Roles('admin')
  updateChannel(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateChannelDto) {
    return this.settings.updateChannel(id, dto);
  }

  @Get('system/status')
  @Roles('admin')
  systemStatus() {
    return this.settings.systemStatus();
  }

  @Post('system/jobs/:id/retry')
  @Roles('admin')
  retryJob(@Param('id') id: string) {
    return this.settings.retryJob(id);
  }

  @Get('global-settings')
  globalSettings() {
    return this.settings.globalSettings();
  }

  @Patch('global-settings')
  @Roles('admin')
  updateGlobalSettings(@Body() dto: UpdateGlobalSettingsDto) {
    return this.settings.updateGlobalSettings(dto as unknown as Record<string, string | undefined>);
  }
}
