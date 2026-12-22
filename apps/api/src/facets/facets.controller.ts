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
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { FacetsService } from './facets.service';
import { CreateFacetDto, UpdateFacetDto } from './facets.dto';
import { Roles } from '../common/decorators';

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

@Controller('facets')
export class FacetsController {
  constructor(private readonly facets: FacetsService) {}

  @Get()
  list(@Query() query: Record<string, string>) {
    return this.facets.list(query);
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

  @Put(':id/translations/:language')
  @Roles('admin')
  saveTranslation(
    @Param('id', ParseIntPipe) id: number,
    @Param('language') language: string,
    @Body() dto: TranslationDto,
  ) {
    return this.facets.saveTranslation(id, language, dto);
  }

  @Delete(':id/translations/:language')
  @Roles('admin')
  removeTranslation(@Param('id', ParseIntPipe) id: number, @Param('language') language: string) {
    return this.facets.removeTranslation(id, language);
  }
}
