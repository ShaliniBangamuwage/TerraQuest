import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsString, Matches, MaxLength } from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthGuard, getAuthenticatedUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  ReelFeedQueryDto,
  ReelHistoryQueryDto,
  ReelInteractionBatchDto,
  ReelRefreshDto,
  UpdateReelPreferencesDto,
} from './reels.dto';
import { ReelsService } from './reels.service';

class ProviderIdParam {
  @IsString()
  @Matches(/^\d{1,20}$/)
  @MaxLength(20)
  providerId!: string;
}

type ReelsRequest = Request & { user?: AuthenticatedUser };

@ApiTags('TerraReels')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('reels')
export class ReelsController {
  constructor(private readonly reels: ReelsService) {}

  @Get('feed')
  feed(@Req() request: ReelsRequest, @Query() query: ReelFeedQueryDto) {
    return this.reels.getFeed(getAuthenticatedUser(request).id, query);
  }

  @Post('feed/refresh')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  refresh(@Req() request: ReelsRequest, @Body() dto: ReelRefreshDto) {
    return this.reels.getFeed(getAuthenticatedUser(request).id, { limit: dto.limit }, true);
  }

  @Post('interactions')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  interactions(@Req() request: ReelsRequest, @Body() dto: ReelInteractionBatchDto) {
    return this.reels.recordEvents(getAuthenticatedUser(request).id, dto.events);
  }

  @Post('interactions/sync')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  syncInteractions(@Req() request: ReelsRequest, @Body() dto: ReelInteractionBatchDto) {
    return this.reels.recordEvents(getAuthenticatedUser(request).id, dto.events);
  }

  @Get('saved')
  saved(@Req() request: ReelsRequest) {
    return this.reels.listSaved(getAuthenticatedUser(request).id);
  }

  @Delete('saved/:providerId')
  removeSaved(@Req() request: ReelsRequest, @Param() params: ProviderIdParam) {
    return this.reels.removeSaved(getAuthenticatedUser(request).id, params.providerId);
  }

  @Get('history')
  history(@Req() request: ReelsRequest, @Query() query: ReelHistoryQueryDto) {
    return this.reels.listHistory(getAuthenticatedUser(request).id, query.cursor);
  }

  @Delete('history')
  clearHistory(@Req() request: ReelsRequest) {
    return this.reels.clearHistory(getAuthenticatedUser(request).id);
  }

  @Get('preferences')
  preferences(@Req() request: ReelsRequest) {
    return this.reels.getPreferences(getAuthenticatedUser(request).id);
  }

  @Put('preferences')
  updatePreferences(@Req() request: ReelsRequest, @Body() dto: UpdateReelPreferencesDto) {
    return this.reels.updatePreferences(getAuthenticatedUser(request).id, dto);
  }

  @Post('recommendations/reset')
  resetRecommendations(@Req() request: ReelsRequest) {
    return this.reels.resetRecommendations(getAuthenticatedUser(request).id);
  }
}
