import { Module } from '@nestjs/common';
import { CatalogController, CollectionController } from './catalog.controller';
import { CatalogService } from './catalog.service';

@Module({
  controllers: [CatalogController, CollectionController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
