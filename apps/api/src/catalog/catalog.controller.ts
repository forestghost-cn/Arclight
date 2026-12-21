import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ArrayNotEmpty, IsArray, IsIn, IsInt } from 'class-validator';
import { CatalogService } from './catalog.service';
import {
  CreateCollectionDto,
  CreateProductDto,
  UpdateCollectionDto,
  UpdateProductDto,
} from './catalog.dto';
import { Roles } from '../common/decorators';

class BulkActionDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  ids!: number[];

  @IsIn(['enable', 'disable', 'delete'])
  action!: 'enable' | 'disable' | 'delete';
}

@Controller('products')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(@Query() query: Record<string, string>) {
    return this.catalog.listProducts(query);
  }

  @Post('bulk')
  @Roles('admin')
  bulk(@Body() dto: BulkActionDto) {
    if (dto.action === 'delete') return this.catalog.bulkDelete(dto.ids);
    return this.catalog.bulkUpdate(dto.ids, dto.action === 'enable');
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.catalog.getProduct(id);
  }

  @Post()
  @Roles('admin')
  create(@Body() dto: CreateProductDto) {
    return this.catalog.createProduct(dto);
  }

  @Patch(':id')
  @Roles('admin')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProductDto) {
    return this.catalog.updateProduct(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.catalog.deleteProduct(id);
  }
}

@Controller('collections')
export class CollectionController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list() {
    return this.catalog.listCollections();
  }

  @Post()
  @Roles('admin')
  create(@Body() dto: CreateCollectionDto) {
    return this.catalog.createCollection(dto);
  }

  @Patch(':id')
  @Roles('admin')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCollectionDto) {
    return this.catalog.updateCollection(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.catalog.deleteCollection(id);
  }
}
