import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import {
  CreatePaymentMethodDto,
  PaymentsService,
  UpdatePaymentMethodDto,
} from './payments.service';
import { Roles } from '../common/decorators';

@Controller('payment-methods')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  list() {
    return this.payments.list();
  }

  @Post()
  @Roles('admin')
  create(@Body() dto: CreatePaymentMethodDto) {
    return this.payments.create(dto);
  }

  @Patch(':id')
  @Roles('admin')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePaymentMethodDto) {
    return this.payments.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.payments.remove(id);
  }
}
