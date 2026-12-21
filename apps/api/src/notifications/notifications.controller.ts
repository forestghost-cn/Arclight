import { Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { Roles } from '../common/decorators';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@Query() query: Record<string, string>) {
    return this.notifications.list(query);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.notifications.detail(id);
  }

  @Post(':id/resend')
  @Roles('admin')
  resend(@Param('id', ParseIntPipe) id: number) {
    return this.notifications.resend(id);
  }
}
