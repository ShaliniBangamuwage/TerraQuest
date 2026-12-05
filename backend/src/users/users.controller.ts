import { Body, Controller, Delete, Get, Patch, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthGuard, getAuthenticatedUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ChangePasswordDto, DeleteAccountDto, UpdatePreferencesDto, UpdateProfileDto } from './users.dto';
import { UsersService } from './users.service';

type UserRequest = Request & { user?: AuthenticatedUser };

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('users/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Get the authenticated profile and preferences' })
  profile(@Req() request: UserRequest) {
    return this.users.profile(getAuthenticatedUser(request).id);
  }

  @Patch()
  updateProfile(@Req() request: UserRequest, @Body() dto: UpdateProfileDto) {
    return this.users.updateProfile(getAuthenticatedUser(request), dto);
  }

  @Patch('preferences')
  updatePreferences(@Req() request: UserRequest, @Body() dto: UpdatePreferencesDto) {
    return this.users.updatePreferences(getAuthenticatedUser(request).id, dto);
  }

  @Patch('password')
  async changePassword(
    @Req() request: UserRequest,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.users.changePassword(getAuthenticatedUser(request).id, dto);
    this.clearSessionCookies(response);
    return result;
  }

  @Delete()
  async deleteAccount(
    @Req() request: UserRequest,
    @Body() dto: DeleteAccountDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.users.deleteAccount(getAuthenticatedUser(request).id, dto);
    this.clearSessionCookies(response);
    return result;
  }

  private clearSessionCookies(response: Response) {
    const secure = process.env.NODE_ENV === 'production';
    response.clearCookie('access_token', { httpOnly: true, secure, sameSite: 'lax', path: '/api' });
    response.clearCookie('refresh_token', { httpOnly: true, secure, sameSite: 'lax', path: '/api/auth' });
  }
}
