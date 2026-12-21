import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import {
  CreateTaxCategoryDto,
  CreateTaxRateDto,
  TaxesService,
  UpdateTaxCategoryDto,
  UpdateTaxRateDto,
} from './taxes.service';
import { Roles } from '../common/decorators';

@Controller()
export class TaxesController {
  constructor(private readonly taxes: TaxesService) {}

  @Get('tax-categories')
  listCategories() {
    return this.taxes.listCategories();
  }

  @Post('tax-categories')
  @Roles('admin')
  createCategory(@Body() dto: CreateTaxCategoryDto) {
    return this.taxes.createCategory(dto);
  }

  @Patch('tax-categories/:id')
  @Roles('admin')
  updateCategory(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTaxCategoryDto) {
    return this.taxes.updateCategory(id, dto);
  }

  @Delete('tax-categories/:id')
  @Roles('admin')
  removeCategory(@Param('id', ParseIntPipe) id: number) {
    return this.taxes.removeCategory(id);
  }

  @Get('tax-rates')
  listRates(@Query() query: Record<string, string>) {
    return this.taxes.listRates(query);
  }

  @Post('tax-rates')
  @Roles('admin')
  createRate(@Body() dto: CreateTaxRateDto) {
    return this.taxes.createRate(dto);
  }

  @Patch('tax-rates/:id')
  @Roles('admin')
  updateRate(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTaxRateDto) {
    return this.taxes.updateRate(id, dto);
  }

  @Delete('tax-rates/:id')
  @Roles('admin')
  removeRate(@Param('id', ParseIntPipe) id: number) {
    return this.taxes.removeRate(id);
  }
}
