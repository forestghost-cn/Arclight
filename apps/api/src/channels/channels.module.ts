import { Global, Module } from '@nestjs/common';
import { ChannelsController } from './channels.controller';
import { ChannelsService } from './channels.service';
import { ChannelMiddleware } from './channels.middleware';

@Global()
@Module({
  controllers: [ChannelsController],
  providers: [ChannelsService, ChannelMiddleware],
  exports: [ChannelsService, ChannelMiddleware],
})
export class ChannelsModule {}
