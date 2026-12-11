import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { GoogleAuthCompletionDto } from './google-oauth.dto';
import { GoogleOAuthService } from './google-oauth.service';

@ApiTags('authentication')
@Controller('auth/google')
export class GoogleAuthController {
  constructor(private readonly oauth: GoogleOAuthService) {}

  @Post('start')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Start server-managed Google OpenID Connect sign-in' })
  start(@Req() request: Request) {
    return this.oauth.startSignIn(request.headers['x-client-platform'] === 'native');
  }

  @Post('complete')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @ApiOperation({ summary: 'Complete an existing native Google sign-in session' })
  async complete(@Body() dto: GoogleAuthCompletionDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.oauth.completeSignIn(dto.completionToken);
    if (!result) response.status(202);
    return result;
  }
}
