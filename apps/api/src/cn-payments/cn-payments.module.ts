import { Module } from '@nestjs/common';
import { CnPaymentsController } from './cn-payments.controller';
import { CnPaymentsService } from './cn-payments.service';
import { PluginsModule } from '../plugins/plugins.module';

@Module({
  imports: [PluginsModule],
  controllers: [CnPaymentsController],
  providers: [CnPaymentsService],
})
export class CnPaymentsModule {}
