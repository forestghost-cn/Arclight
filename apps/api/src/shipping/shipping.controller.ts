import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import {
  CreateShippingMethodDto,
  ShippingService,
  UpdateShippingMethodDto,
} from './shipping.service';
import { Roles } from '../common/decorators';

@Controller('shipping-methods')
export class ShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get()
  list() {
    return this.shipping.list();
  }

  @Post()
  @Roles('admin')
  create(@Body() dto: CreateShippingMethodDto) {
    return this.shipping.create(dto);
  }

  @Patch(':id')
  @Roles('admin')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateShippingMethodDto) {
    return this.shipping.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.shipping.remove(id);
  }
}
