import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { OrdersService } from './orders.service';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';

class TransitionDto {
  @IsString()
  @MinLength(1)
  transition!: string;

  @IsOptional()
  @IsString()
  note?: string;
}

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@Query() query: Record<string, string>) {
    return this.orders.list(query);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.orders.getOrder(id);
  }

  @Post(':id/transitions')
  @Roles('admin')
  transition(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TransitionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.transition(id, dto.transition, dto.note, user);
  }
}
