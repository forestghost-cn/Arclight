import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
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

class OrderLineDto {
  @IsString()
  @IsNotEmpty()
  sku!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

class OrderAddressDto {
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @IsString()
  @IsNotEmpty()
  street!: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  province?: string;

  @IsOptional()
  @IsString()
  postalCode?: string;

  @IsString()
  @IsNotEmpty()
  country!: string;

  @IsOptional()
  @IsString()
  phone?: string;
}

class CreateOrderDto {
  @IsOptional()
  @IsInt()
  customerId?: number;

  @IsOptional()
  @IsEmail()
  customerEmail?: string;

  @IsOptional()
  @IsString()
  customerFirstName?: string;

  @IsOptional()
  @IsString()
  customerLastName?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  lines!: OrderLineDto[];

  @IsOptional()
  @IsString()
  shippingMethodCode?: string;

  @IsOptional()
  @IsString()
  paymentMethodCode?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  couponCodes?: string[];

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => OrderAddressDto)
  address?: OrderAddressDto;
}

class UpdateLinesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  lines!: OrderLineDto[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  couponCodes?: string[];

  @IsOptional()
  @IsString()
  note?: string;
}

class FulfillmentLineDto {
  @IsInt()
  lineId!: number;

  @IsInt()
  @Min(1)
  quantity!: number;
}

class CreateFulfillmentDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FulfillmentLineDto)
  lines?: FulfillmentLineDto[];

  @IsOptional()
  @IsString()
  carrier?: string;

  @IsOptional()
  @IsString()
  trackingNumber?: string;
}

class UpdateFulfillmentDto {
  @IsIn(['Delivered'])
  state!: string;
}

class CreateRefundDto {
  @IsInt()
  @Min(1)
  amountCents!: number;

  @IsOptional()
  @IsString()
  reason?: string;
}

class UpdateRefundDto {
  @IsIn(['Refunded', 'Cancelled'])
  state!: string;
}

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@Query() query: Record<string, string>) {
    return this.orders.list(query);
  }

  /** Declared before `:id` so the literal path wins the route match. */
  @Get('form-options')
  formOptions() {
    return this.orders.formOptions();
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.orders.getOrder(id);
  }

  @Post()
  @Roles('admin')
  create(@Body() dto: CreateOrderDto, @CurrentUser() user: AuthUser) {
    return this.orders.createOrder(dto, user);
  }

  @Patch(':id/lines')
  @Roles('admin')
  updateLines(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLinesDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.updateLines(id, dto, user);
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

  @Post(':id/fulfillments')
  @Roles('admin')
  fulfill(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateFulfillmentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.fulfill(id, dto, user);
  }

  @Patch(':id/fulfillments/:fulfillmentId')
  @Roles('admin')
  updateFulfillment(
    @Param('id', ParseIntPipe) id: number,
    @Param('fulfillmentId', ParseIntPipe) fulfillmentId: number,
    @Body() dto: UpdateFulfillmentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.updateFulfillment(id, fulfillmentId, dto, user);
  }

  @Post(':id/refunds')
  @Roles('admin')
  refund(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateRefundDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.refund(id, dto, user);
  }

  @Patch(':id/refunds/:refundId')
  @Roles('admin')
  updateRefund(
    @Param('id', ParseIntPipe) id: number,
    @Param('refundId', ParseIntPipe) refundId: number,
    @Body() dto: UpdateRefundDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orders.updateRefund(id, refundId, dto, user);
  }
}
