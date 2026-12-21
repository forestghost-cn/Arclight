import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { FacetsService } from './facets.service';
import { CreateFacetDto, UpdateFacetDto } from './facets.dto';
import { Roles } from '../common/decorators';

@Controller('facets')
export class FacetsController {
  constructor(private readonly facets: FacetsService) {}

  @Get()
  list() {
    return this.facets.list();
  }

  @Post()
  @Roles('admin')
  create(@Body() dto: CreateFacetDto) {
    return this.facets.create(dto);
  }

  @Patch(':id')
  @Roles('admin')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateFacetDto) {
    return this.facets.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.facets.remove(id);
  }
}
