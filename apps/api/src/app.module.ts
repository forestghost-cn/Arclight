import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DbModule } from './db/db.module';
import { InfraModule } from './infra/infra.module';
import { ChannelsModule } from './channels/channels.module';
import { ChannelMiddleware } from './channels/channels.middleware';
import { CustomFieldsModule } from './custom-fields/custom-fields.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { OrdersModule } from './orders/orders.module';
import { CustomersModule } from './customers/customers.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { SettingsModule } from './settings/settings.module';
import { FacetsModule } from './facets/facets.module';
import { AssetsModule } from './assets/assets.module';
import { PromotionsModule } from './promotions/promotions.module';
import { ShippingModule } from './shipping/shipping.module';
import { PaymentsModule } from './payments/payments.module';
import { TaxesModule } from './taxes/taxes.module';
import { CnPaymentsModule } from './cn-payments/cn-payments.module';
import { PluginsModule } from './plugins/plugins.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { StorefrontModule } from './storefront/storefront.module';
import { JwtAuthGuard, RolesGuard } from './auth/auth.guard';
import { AppController } from './app.controller';

@Module({
  imports: [
    DbModule,
    InfraModule,
    ChannelsModule,
    CustomFieldsModule,
    AuthModule,
    CatalogModule,
    OrdersModule,
    CustomersModule,
    DashboardModule,
    SettingsModule,
    FacetsModule,
    AssetsModule,
    PromotionsModule,
    ShippingModule,
    PaymentsModule,
    TaxesModule,
    CnPaymentsModule,
    PluginsModule,
    NotificationsModule,
    ApiKeysModule,
    WebhooksModule,
    StorefrontModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Channel resolution runs before the guards so every service and cache key
    // downstream shares the same scope.
    consumer.apply(ChannelMiddleware).forRoutes({ path: '{*splat}', method: RequestMethod.ALL });
  }
}
