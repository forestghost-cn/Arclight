import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ArrayNotEmpty, IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString } from 'class-validator';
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

class TranslationDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  slug?: string;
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
  detail(@Param('id', ParseIntPipe) id: number, @Query() query: Record<string, string>) {
    return this.catalog.getProduct(id, query);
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

  @Put(':id/translations/:language')
  @Roles('admin')
  saveTranslation(
    @Param('id', ParseIntPipe) id: number,
    @Param('language') language: string,
    @Body() dto: TranslationDto,
  ) {
    return this.catalog.saveProductTranslation(id, language, dto);
  }

  @Delete(':id/translations/:language')
  @Roles('admin')
  removeTranslation(@Param('id', ParseIntPipe) id: number, @Param('language') language: string) {
    return this.catalog.removeProductTranslation(id, language);
  }
}

@Controller('collections')
export class CollectionController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(@Query() query: Record<string, string>) {
    return this.catalog.listCollections(query);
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

  @Put(':id/translations/:language')
  @Roles('admin')
  saveTranslation(
    @Param('id', ParseIntPipe) id: number,
    @Param('language') language: string,
    @Body() dto: TranslationDto,
  ) {
    return this.catalog.saveCollectionTranslation(id, language, dto);
  }

  @Delete(':id/translations/:language')
  @Roles('admin')
  removeTranslation(@Param('id', ParseIntPipe) id: number, @Param('language') language: string) {
    return this.catalog.removeCollectionTranslation(id, language);
  }
}
