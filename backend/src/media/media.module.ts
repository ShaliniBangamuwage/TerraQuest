import { Module } from '@nestjs/common';
import { LicensedAudioService } from './licensed-audio.service';
import { MediaController } from './media.controller';
import { PixabayMediaService } from './pixabay-media.service';

@Module({
  controllers: [MediaController],
  providers: [LicensedAudioService, PixabayMediaService],
  exports: [PixabayMediaService],
})
export class MediaModule {}
