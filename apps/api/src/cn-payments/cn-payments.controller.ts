import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import {
  CnPaymentsService,
  CreateCnIntentDto,
  UpdateCnProviderDto,
} from './cn-payments.service';
import { Roles } from '../common/decorators';

@Controller('cn-payments')
export class CnPaymentsController {
  constructor(private readonly cnPayments: CnPaymentsService) {}

  @Get('providers')
  providers() {
    return this.cnPayments.providers();
  }

  @Patch('providers/:provider')
  @Roles('admin')
  updateProvider(
    @Param('provider') provider: string,
    @Body() dto: UpdateCnProviderDto,
  ) {
    return this.cnPayments.updateProvider(provider, dto);
  }

  @Get('intents')
  intents(@Query('limit') limit?: string) {
    const parsed = Number.parseInt(limit ?? '', 10);
    return this.cnPayments.intents(Number.isFinite(parsed) ? parsed : 8);
  }

  @Post('intents')
  @Roles('admin')
  createIntent(@Body() dto: CreateCnIntentDto) {
    return this.cnPayments.createIntent(dto);
  }

  @Post('intents/:id/simulate')
  @Roles('admin')
  simulate(@Param('id', ParseIntPipe) id: number) {
    return this.cnPayments.simulatePaid(id);
  }
}
