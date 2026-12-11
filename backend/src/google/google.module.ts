import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GoogleAuthController } from './google-auth.controller';
import { GoogleController } from './google.controller';
import { GoogleOAuthController } from './google-oauth.controller';
import { GoogleOAuthService } from './google-oauth.service';
import { GoogleService } from './google.service';

@Module({
  imports: [AuthModule],
  controllers: [GoogleAuthController, GoogleController, GoogleOAuthController],
  providers: [GoogleService, GoogleOAuthService],
})
export class GoogleModule {}
