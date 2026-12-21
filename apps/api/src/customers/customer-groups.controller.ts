import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { CustomerGroupsService } from './customer-groups.service';
import {
  AddGroupMembersDto,
  CreateCustomerGroupDto,
  UpdateCustomerGroupDto,
} from './customer-groups.dto';
import { Roles } from '../common/decorators';

@Controller('customer-groups')
export class CustomerGroupsController {
  constructor(private readonly groups: CustomerGroupsService) {}

  @Get()
  list() {
    return this.groups.list();
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.groups.getGroup(id);
  }

  @Post()
  @Roles('admin')
  create(@Body() dto: CreateCustomerGroupDto) {
    return this.groups.create(dto);
  }

  @Patch(':id')
  @Roles('admin')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCustomerGroupDto) {
    return this.groups.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.groups.remove(id);
  }

  @Post(':id/members')
  @Roles('admin')
  addMembers(@Param('id', ParseIntPipe) id: number, @Body() dto: AddGroupMembersDto) {
    return this.groups.addMembers(id, dto);
  }

  @Delete(':id/members/:customerId')
  @Roles('admin')
  removeMember(
    @Param('id', ParseIntPipe) id: number,
    @Param('customerId', ParseIntPipe) customerId: number,
  ) {
    return this.groups.removeMember(id, customerId);
  }
}
