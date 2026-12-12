import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthGuard, getAuthenticatedUser } from './auth.guard';
import type { AuthenticatedUser } from './auth.types';
import { AuthService } from './auth.service';
import { GoogleLoginDto, LoginDto, RefreshDto, RegisterDto } from './auth.dto';

type RequestWithCookies = Request & { cookies?: Record<string, string>; user?: AuthenticatedUser };
const ACCESS_COOKIE = 'access_token';
const REFRESH_COOKIE = 'refresh_token';

@ApiTags('authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Create a persistent TerraQuest account' })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Get('google/config')
  @ApiOperation({ summary: 'Report whether Google sign-in is configured for a client' })
  googleConfig(@Query('clientId') clientId?: string) {
    return { enabled: this.auth.isGoogleClientConfigured(clientId) };
  }

  @Post('google')
  @ApiOperation({ summary: 'Verify a Google identity token and create a TerraQuest session' })
  async googleLogin(
    @Body() dto: GoogleLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const userAgent = request.headers['user-agent'];
    const tokens = await this.auth.loginWithGoogle(
      dto.idToken,
      Array.isArray(userAgent) ? userAgent.join(', ') : userAgent,
    );
    return this.respondWithSession(tokens, request, response);
  }

  @Post('login')
  @ApiOperation({ summary: 'Authenticate and create a refresh session' })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const userAgent = request.headers['user-agent'];
    const tokens = await this.auth.login(dto, Array.isArray(userAgent) ? userAgent.join(', ') : userAgent);
    return this.respondWithSession(tokens, request, response);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Rotate the refresh token and issue a new access token' })
  async refresh(
    @Body() dto: RefreshDto,
    @Req() request: RequestWithCookies,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = request.cookies?.[REFRESH_COOKIE] ?? dto.refreshToken;
    if (!token) throw new UnauthorizedException('Refresh token is required');
    const userAgent = request.headers['user-agent'];
    const tokens = await this.auth.refresh(token, Array.isArray(userAgent) ? userAgent.join(', ') : userAgent);
    return this.respondWithSession(tokens, request, response);
  }

  @Post('logout')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  async logout(
    @Req() request: RequestWithCookies,
    @Res({ passthrough: true }) response: Response,
  ) {
    getAuthenticatedUser(request);
    const authorization = request.headers.authorization;
    const token = authorization?.startsWith('Bearer ')
      ? authorization.slice(7)
      : request.cookies?.[ACCESS_COOKIE];
    if (!token) throw new UnauthorizedException('Session is unavailable');
    const claims = await this.authSessionId(token);
    await this.auth.logout(claims);
    this.clearCookies(response);
    return { success: true };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Return the current authenticated profile' })
  me(@Req() request: RequestWithCookies) {
    return getAuthenticatedUser(request);
  }

  private async authSessionId(accessToken: string): Promise<string> {
    return this.auth.getSessionId(accessToken);
  }

  private respondWithSession(
    tokens: Awaited<ReturnType<AuthService['login']>>,
    request: Request,
    response: Response,
  ) {
    if (request.headers['x-client-platform'] === 'native') {
      this.clearCookies(response);
      return {
        user: tokens.user,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      };
    }
    const secure = process.env.NODE_ENV === 'production';
    response.cookie(ACCESS_COOKIE, tokens.accessToken, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/api',
      maxAge: 15 * 60 * 1000,
    });
    response.cookie(REFRESH_COOKIE, tokens.refreshToken, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/api/auth',
      maxAge: tokens.refreshExpiresAt.getTime() - Date.now(),
    });
    return { user: tokens.user };
  }

  private clearCookies(response: Response) {
    const secure = process.env.NODE_ENV === 'production';
    response.clearCookie(ACCESS_COOKIE, { httpOnly: true, secure, sameSite: 'lax', path: '/api' });
    response.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure, sameSite: 'lax', path: '/api/auth' });
  }
}
