import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from '../common/decorators';
import { StorefrontRateLimitGuard } from './storefront.guard';
import { StorefrontService, type StorefrontResult } from './storefront.service';
import { StorefrontCommerceService } from './storefront-commerce.service';
import {
  CartLineDto,
  CheckoutDto,
  CreateCartDto,
  PaymentCallbackDto,
  UpdateCartDto,
  UpdateCartLineDto,
} from './storefront.dto';

/**
 * Public, read-mostly shop API. Nothing here reuses the admin guards: routes are
 * explicitly `@Public()` and the only protection is the storefront limiter.
 */
@Public()
@UseGuards(StorefrontRateLimitGuard)
@Controller('storefront')
export class StorefrontController {
  constructor(
    private readonly storefront: StorefrontService,
    private readonly commerce: StorefrontCommerceService,
  ) {}

  private respond<T>(response: Response, result: StorefrontResult<T>): T {
    response.setHeader('X-Arclight-Cache', result.cache);
    return result.value;
  }

  @Get('products')
  async products(
    @Query() query: Record<string, string>,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respond(response, await this.storefront.listProducts(query));
  }

  @Get('products/:slug')
  async product(
    @Param('slug') slug: string,
    @Query() query: Record<string, string>,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respond(response, await this.storefront.getProduct(slug, query));
  }

  @Get('collections')
  async collections(
    @Query() query: Record<string, string>,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respond(response, await this.storefront.listCollections(query));
  }

  @Get('facets')
  async facets(
    @Query() query: Record<string, string>,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respond(response, await this.storefront.listFacets(query));
  }

  @Get('stock')
  async stock(
    @Query() query: Record<string, string>,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respond(response, await this.storefront.stock(query));
  }

  @Post('carts')
  createCart(@Body() dto: CreateCartDto) {
    return this.commerce.createCart(dto);
  }

  @Get('carts/:token')
  getCart(@Param('token') token: string) {
    return this.commerce.getCart(token);
  }

  @Patch('carts/:token')
  updateCart(@Param('token') token: string, @Body() dto: UpdateCartDto) {
    return this.commerce.updateCart(token, dto);
  }

  @Post('carts/:token/lines')
  addLine(@Param('token') token: string, @Body() dto: CartLineDto) {
    return this.commerce.addLine(token, dto);
  }

  @Patch('carts/:token/lines/:sku')
  updateLine(
    @Param('token') token: string,
    @Param('sku') sku: string,
    @Body() dto: UpdateCartLineDto,
  ) {
    return this.commerce.updateLine(token, sku, dto.quantity);
  }

  @Delete('carts/:token/lines/:sku')
  removeLine(@Param('token') token: string, @Param('sku') sku: string) {
    return this.commerce.removeLine(token, sku);
  }

  @Post('checkout')
  checkout(@Body() dto: CheckoutDto) {
    return this.commerce.checkout(dto);
  }
}

/**
 * Payment provider callback. Kept on its own route so it can be mounted behind a
 * different network policy while still relying on the order domain to move the
 * order through its payment states.
 */
@Public()
@UseGuards(StorefrontRateLimitGuard)
@Controller('storefront/payments')
export class StorefrontPaymentsController {
  constructor(private readonly commerce: StorefrontCommerceService) {}

  @Post('callback')
  callback(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-arclight-signature') signature: string | undefined,
    @Body() dto: PaymentCallbackDto,
  ) {
    return this.commerce.handlePaymentCallback(request.rawBody, signature, dto);
  }
}
