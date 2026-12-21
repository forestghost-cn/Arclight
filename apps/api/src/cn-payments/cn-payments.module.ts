import { Module } from '@nestjs/common';
import { CnPaymentsController } from './cn-payments.controller';
import { CnPaymentsService } from './cn-payments.service';

@Module({
  controllers: [CnPaymentsController],
  providers: [CnPaymentsService],
})
export class CnPaymentsModule {}
