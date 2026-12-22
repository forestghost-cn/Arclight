import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { StorefrontController, StorefrontPaymentsController } from './storefront.controller';
import { StorefrontService } from './storefront.service';
import { StorefrontCommerceService } from './storefront-commerce.service';
import { StorefrontRateLimitGuard } from './storefront.guard';

@Module({
  imports: [OrdersModule],
  controllers: [StorefrontController, StorefrontPaymentsController],
  providers: [StorefrontService, StorefrontCommerceService, StorefrontRateLimitGuard],
})
export class StorefrontModule {}
