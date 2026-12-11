import { Controller, Get, Header, Param, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { LicensedAudioService } from './licensed-audio.service';
import { PixabayMediaService } from './pixabay-media.service';

@ApiTags('Media')
@Controller('media')
export class MediaController {
  constructor(
    private readonly media: PixabayMediaService,
    private readonly licensedAudio: LicensedAudioService,
  ) {}

  @Get('photos')
  @ApiOperation({ summary: 'Search attributed travel photos with server-hosted image assets' })
  @ApiQuery({ name: 'query', required: true })
  @ApiQuery({ name: 'perPage', required: false })
  photos(@Query('query') query: string, @Query('perPage') perPage?: string) {
    return this.media.searchPhotos(query, perPage);
  }

  @Get('reels')
  @ApiOperation({ summary: 'Search attributed portrait travel videos for TerraReels' })
  @ApiQuery({ name: 'query', required: false })
  @ApiQuery({ name: 'perPage', required: false })
  @ApiQuery({ name: 'page', required: false })
  reels(
    @Query('query') query = 'island waterfall',
    @Query('perPage') perPage?: string,
    @Query('page') page?: string,
  ) {
    return this.media.searchReels(query, perPage, page);
  }

  @Get('soundtracks')
  @ApiOperation({ summary: 'Search for CC0-licensed travel soundtracks' })
  @ApiQuery({ name: 'query', required: true })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  soundtracks(@Query('query') query: string) {
    return this.licensedAudio.search(query);
  }

  @Get('reels/:id/thumbnail')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Header('Cache-Control', 'public, max-age=86400, stale-while-revalidate=86400')
  async reelThumbnail(@Param('id') id: string, @Res() response: Response) {
    const image = await this.media.getHostedReelThumbnail(id);
    response
      .status(200)
      .type(image.contentType)
      .set('X-Content-Type-Options', 'nosniff')
      .send(image.body);
  }

  @Get('photos/:id/asset')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Header('Cache-Control', 'public, max-age=86400, stale-while-revalidate=86400')
  async photoAsset(@Param('id') id: string, @Res() response: Response) {
    const image = await this.media.getHostedPhoto(id);
    response
      .status(200)
      .type(image.contentType)
      .set('X-Content-Type-Options', 'nosniff')
      .send(image.body);
  }
}
