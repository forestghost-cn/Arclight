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
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import {
  CUSTOM_FIELD_ENTITIES,
  CUSTOM_FIELD_TYPES,
  CustomFieldsService,
} from './custom-fields.service';
import { Roles } from '../common/decorators';

class CreateCustomFieldDto {
  @IsIn(CUSTOM_FIELD_ENTITIES as unknown as string[])
  entity!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-zA-Z][a-zA-Z0-9_]*$/, {
    message: 'A field key must start with a letter and use letters, numbers or underscores',
  })
  key!: string;

  @IsString()
  @IsNotEmpty()
  label!: string;

  @IsIn(CUSTOM_FIELD_TYPES as unknown as string[])
  type!: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

class UpdateCustomFieldDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  label?: string;

  @IsOptional()
  @IsIn(CUSTOM_FIELD_TYPES as unknown as string[])
  type?: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

@Controller('custom-fields')
export class CustomFieldsController {
  constructor(private readonly customFields: CustomFieldsService) {}

  @Get()
  list(@Query('entity') entity?: string) {
    return this.customFields.list(entity);
  }

  /** Read model that only exposes fields marked as public. */
  @Get('values/:entity/:id')
  values(@Param('entity') entity: string, @Param('id', ParseIntPipe) id: number) {
    return this.customFields.valuesFor(entity, id, true);
  }

  @Post()
  @Roles('admin')
  create(@Body() dto: CreateCustomFieldDto) {
    return this.customFields.create(dto);
  }

  @Patch(':id')
  @Roles('admin')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCustomFieldDto) {
    return this.customFields.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.customFields.remove(id);
  }
}
