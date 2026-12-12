import { Injectable } from '@nestjs/common';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';

@Injectable()
export class GoogleIdentityVerifier {
  private readonly client = new OAuth2Client();

  async verify(idToken: string, audiences: string[]): Promise<TokenPayload | undefined> {
    const ticket = await this.client.verifyIdToken({ idToken, audience: audiences });
    return ticket.getPayload();
  }
}
