import { Module } from '@nestjs/common';
import { MediaController } from './media.controller';
import { PixabayMediaService } from './pixabay-media.service';

@Module({
  controllers: [MediaController],
  providers: [PixabayMediaService],
  exports: [PixabayMediaService],
})
export class MediaModule {}
