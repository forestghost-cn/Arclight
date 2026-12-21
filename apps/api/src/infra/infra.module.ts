import { Global, Module } from '@nestjs/common';
import { RedisService } from './redis.service';
import { CacheService } from './cache.service';
import { QueueService } from './queue.service';

@Global()
@Module({
  providers: [RedisService, CacheService, QueueService],
  exports: [RedisService, CacheService, QueueService],
})
export class InfraModule {}
