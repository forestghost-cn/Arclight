import { Module } from '@nestjs/common';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CustomerGroupsController } from './customer-groups.controller';
import { CustomerGroupsService } from './customer-groups.service';

@Module({
  controllers: [CustomersController, CustomerGroupsController],
  providers: [CustomersService, CustomerGroupsService],
})
export class CustomersModule {}
