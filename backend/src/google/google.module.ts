import { Module } from '@nestjs/common';
import { GoogleController } from './google.controller';
import { GoogleOAuthController } from './google-oauth.controller';
import { GoogleOAuthService } from './google-oauth.service';
import { GoogleService } from './google.service';

@Module({
  controllers: [GoogleController, GoogleOAuthController],
  providers: [GoogleService, GoogleOAuthService],
})
export class GoogleModule {}
