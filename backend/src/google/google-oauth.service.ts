import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { GoogleIntegration, googleIntegrations } from './google-oauth.dto';
import {
  createPkcePair,
  decryptGoogleSecret,
  encryptGoogleSecret,
  hashOAuthState,
  validateGoogleRedirectUri,
} from './google-oauth.security';

type JsonRecord = Record<string, unknown>;
type GoogleConnection = {
  id: string;
  userId: string;
  integration: string;
  googleSub: string;
  googleEmail: string;
  scopes: string[];
  encryptedAccessToken: string;
  encryptedRefreshToken: string | null;
  accessTokenExpiresAt: Date;
};
type OAuthState = {
  stateHash: string;
  userId: string | null;
  integration: string | null;
  flow: string;
  nativeClient: boolean;
  encryptedVerifier: string;
  encryptedNonce: string | null;
  completionHash: string | null;
  expiresAt: Date;
};
type OAuthTokens = {
  access_token: string;
  id_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
};

const apiScopes: Record<GoogleIntegration, string> = {
  calendar: 'https://www.googleapis.com/auth/calendar.events',
  drive: 'https://www.googleapis.com/auth/drive.appdata',
  gmail: 'https://www.googleapis.com/auth/gmail.readonly',
};
const identityScopes = ['openid', 'email'];
const integrationNames: Record<GoogleIntegration, string> = {
  calendar: 'Calendar',
  drive: 'Drive appData',
  gmail: 'Gmail',
};
const maximumSnapshotBytes = 5_000_000;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeText(value: unknown, maximum = 300): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maximum);
}

function isIntegration(value: string): value is GoogleIntegration {
  return (googleIntegrations as readonly string[]).includes(value);
}

function requiredText(value: unknown, maximum: number): string | null {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maximum
    ? value.trim()
    : null;
}

function validDate(value: unknown): Date | null {
  if (typeof value !== 'string' && !(value instanceof Date)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function validDecimal(value: unknown): string | null {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !/^\d{1,10}(?:\.\d{1,2})?$/.test(text)) return null;
  return text;
}

function jsonObject(value: unknown): Prisma.InputJsonValue {
  return isRecord(value) ? value as Prisma.InputJsonValue : {};
}

function hashValue(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

@Injectable()
export class GoogleOAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly auth: AuthService,
  ) {}

  async start(userId: string, integration: GoogleIntegration): Promise<{ authorizationUrl: string }> {
    this.assertIntegration(integration);
    this.oauthConfiguration();
    const redirectUri = validateGoogleRedirectUri(this.config.get<string>('GOOGLE_OAUTH_REDIRECT_URI'));
    const key = this.encryptionKey();
    const state = randomBytes(32).toString('base64url');
    const { verifier, challenge } = createPkcePair();
    const now = new Date();
    await this.prisma.googleOAuthState.deleteMany({ where: { expiresAt: { lte: now } } });
    await this.prisma.googleOAuthState.create({
      data: {
        stateHash: hashOAuthState(state),
        userId,
        integration,
        flow: 'link',
        nativeClient: false,
        encryptedVerifier: encryptGoogleSecret(verifier, key),
        encryptedNonce: null,
        completionHash: null,
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      },
    });

    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', this.clientId());
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', [...identityScopes, apiScopes[integration]].join(' '));
    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('include_granted_scopes', 'true');
    url.searchParams.set('prompt', 'consent');
    return { authorizationUrl: url.toString() };
  }

  async startSignIn(nativeClient: boolean): Promise<{ authorizationUrl: string; completionToken?: string }> {
    this.oauthConfiguration();
    if (!nativeClient) this.webAuthOrigin();
    const redirectUri = validateGoogleRedirectUri(this.config.get<string>('GOOGLE_OAUTH_REDIRECT_URI'));
    const key = this.encryptionKey();
    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const completionToken = nativeClient ? randomBytes(32).toString('base64url') : undefined;
    const { verifier, challenge } = createPkcePair();
    const now = new Date();
    await this.prisma.googleOAuthState.deleteMany({ where: { expiresAt: { lte: now } } });
    await this.prisma.googleAuthCompletion.deleteMany({ where: { expiresAt: { lte: now } } });
    await this.prisma.googleOAuthState.create({
      data: {
        stateHash: hashOAuthState(state),
        userId: null,
        integration: null,
        flow: 'signin',
        nativeClient,
        encryptedVerifier: encryptGoogleSecret(verifier, key),
        encryptedNonce: encryptGoogleSecret(nonce, key),
        completionHash: completionToken ? hashOAuthState(completionToken) : null,
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      },
    });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', this.clientId());
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email');
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('prompt', 'select_account');
    return {
      authorizationUrl: url.toString(),
      ...(completionToken ? { completionToken } : {}),
    };
  }

  async callback(
    code: string | undefined,
    state: string,
    providerError?: string,
    userAgent?: string,
  ) {
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(state)) {
      throw new UnauthorizedException('Google authorization state is invalid or expired.');
    }
    const pending = await this.consumeState(state);
    if (pending.flow === 'signin') {
      return this.completeGoogleSignIn(pending, code, providerError, userAgent);
    }
    const integration = pending.integration;
    if (pending.flow !== 'link' || !pending.userId || !integration || !isIntegration(integration)) {
      throw new UnauthorizedException('Google authorization state is invalid or expired.');
    }
    if (providerError) {
      const error = providerError === 'access_denied' ? 'consent_denied' : 'authorization_failed';
      throw new BadRequestException(`Google ${integrationNames[integration]} connection was not completed (${error}).`);
    }
    if (!code || code.length > 2048) {
      throw new BadRequestException('Google did not return an authorization code.');
    }

    const redirectUri = validateGoogleRedirectUri(this.config.get<string>('GOOGLE_OAUTH_REDIRECT_URI'));
    const key = this.encryptionKey();
    const verifier = decryptGoogleSecret(pending.encryptedVerifier, key);
    const tokens = await this.exchangeCode(code, verifier, redirectUri);
    const grantedScopes = tokens.scope ? tokens.scope.split(/\s+/).filter(Boolean) : [];
    const identityGranted = grantedScopes.includes('openid') &&
      (grantedScopes.includes('email') || grantedScopes.includes('https://www.googleapis.com/auth/userinfo.email'));
    if (grantedScopes.length &&
        (!identityGranted || !grantedScopes.includes(apiScopes[integration]))) {
      throw new ForbiddenException(`Google did not grant the required ${integrationNames[integration]} permission.`);
    }
    const identity = await this.fetchUserInfo(tokens.access_token);
    const otherAccount = await this.prisma.googleConnection.findFirst({
      where: { userId: pending.userId, googleSub: { not: identity.sub } },
      select: { id: true },
    });
    if (otherAccount) {
      throw new ConflictException('Unlink the existing Google account before linking a different account.');
    }
    const identityOwner = await this.prisma.googleIdentity.findUnique({
      where: { googleSub: identity.sub },
      select: { userId: true },
    });
    if (identityOwner && identityOwner.userId !== pending.userId) {
      throw new ConflictException('This Google account is already linked to a different TerraQuest account.');
    }
    const anotherIdentity = await this.prisma.googleIdentity.findFirst({
      where: { userId: pending.userId, googleSub: { not: identity.sub } },
      select: { googleSub: true },
    });
    if (anotherIdentity) {
      throw new ConflictException('Unlink the existing Google account before linking a different account.');
    }
    const linkedIdentity = await this.prisma.googleIdentity.upsert({
      where: { googleSub: identity.sub },
      create: { googleSub: identity.sub, userId: pending.userId, googleEmail: identity.email },
      update: { googleEmail: identity.email },
    });
    if (linkedIdentity.userId !== pending.userId) {
      throw new ConflictException('This Google account is already linked to a different TerraQuest account.');
    }

    const scopes = grantedScopes.length
      ? grantedScopes
      : [...identityScopes, apiScopes[integration]];
    const expiresIn = Number.isInteger(tokens.expires_in) && (tokens.expires_in as number) > 0
      ? Math.min(tokens.expires_in as number, 86_400)
      : 3600;
    await this.prisma.googleConnection.upsert({
      where: { userId_integration: { userId: pending.userId, integration } },
      create: {
        userId: pending.userId,
        integration,
        googleSub: identity.sub,
        googleEmail: identity.email,
        scopes,
        encryptedAccessToken: encryptGoogleSecret(tokens.access_token, key),
        encryptedRefreshToken: tokens.refresh_token
          ? encryptGoogleSecret(tokens.refresh_token, key)
          : null,
        accessTokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
      },
      update: {
        googleSub: identity.sub,
        googleEmail: identity.email,
        scopes,
        encryptedAccessToken: encryptGoogleSecret(tokens.access_token, key),
        ...(tokens.refresh_token
          ? { encryptedRefreshToken: encryptGoogleSecret(tokens.refresh_token, key) }
          : {}),
        accessTokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
      },
    });
    return { connected: true, integration, email: identity.email };
  }

  async status(userId: string) {
    const connections = await this.prisma.googleConnection.findMany({
      where: { userId },
      select: {
        integration: true,
        googleEmail: true,
        scopes: true,
        accessTokenExpiresAt: true,
        updatedAt: true,
      },
      orderBy: { integration: 'asc' },
    });
    const connected = new Map(connections.map(connection => [connection.integration, connection]));
    return Object.fromEntries(googleIntegrations.map(integration => {
      const link = connected.get(integration);
      return [integration, link ? {
        connected: true,
        email: link.googleEmail,
        scopes: link.scopes,
        accessTokenExpiresAt: link.accessTokenExpiresAt,
        updatedAt: link.updatedAt,
      } : { connected: false }];
    }));
  }

  async unlink(userId: string, integration: GoogleIntegration) {
    this.assertIntegration(integration);
    const connection = await this.prisma.googleConnection.findUnique({
      where: { userId_integration: { userId, integration } },
    }) as GoogleConnection | null;
    if (!connection) throw new NotFoundException('Google integration is not connected.');
    let revoked = false;
    try {
      const key = this.encryptionKey();
      const token = connection.encryptedRefreshToken
        ? decryptGoogleSecret(connection.encryptedRefreshToken, key)
        : decryptGoogleSecret(connection.encryptedAccessToken, key);
      await this.revoke(token);
      revoked = true;
    } catch {
      // Local unlink must remain available if credentials or the Google revocation endpoint are unavailable.
    }
    const linkedIntegrations = revoked
      ? await this.prisma.googleConnection.findMany({
        where: { userId, googleSub: connection.googleSub },
        select: { integration: true },
      })
      : [{ integration }];
    await this.prisma.googleConnection.deleteMany({
      where: revoked ? { userId, googleSub: connection.googleSub } : { id: connection.id, userId },
    });
    const remainingConnections = await this.prisma.googleConnection.findFirst({
      where: { userId, googleSub: connection.googleSub },
      select: { id: true },
    });
    if (!remainingConnections) {
      await this.prisma.googleIdentity.deleteMany({
        where: { userId, googleSub: connection.googleSub },
      });
    }
    return {
      disconnected: true,
      integration,
      unlinkedIntegrations: linkedIntegrations.map(link => link.integration),
      revocation: revoked ? 'confirmed' : 'unconfirmed',
      ...(revoked ? {} : { warning: 'Google could not confirm token revocation; the token may remain usable until expiry.' }),
    };
  }

  async calendarEvents(userId: string) {
    const token = await this.getAccessToken(userId, 'calendar');
    const start = new Date();
    const end = new Date(start.getTime() + 90 * 24 * 60 * 60_000);
    const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
    url.searchParams.set('timeMin', start.toISOString());
    url.searchParams.set('timeMax', end.toISOString());
    url.searchParams.set('singleEvents', 'true');
    url.searchParams.set('orderBy', 'startTime');
    url.searchParams.set('maxResults', '50');
    const response = await this.googleJson(url.toString(), { headers: { Authorization: `Bearer ${token}` } }, 'Google Calendar');
    const items = isRecord(response) && Array.isArray(response.items) ? response.items : [];
    return {
      syncedAt: new Date().toISOString(),
      events: items.flatMap(item => {
        if (!isRecord(item) || typeof item.id !== 'string') return [];
        return [{
          id: safeText(item.id, 256),
          summary: safeText(item.summary, 300),
          start: isRecord(item.start) ? safeText(item.start.dateTime ?? item.start.date, 50) : '',
          end: isRecord(item.end) ? safeText(item.end.dateTime ?? item.end.date, 50) : '',
          ...(typeof item.location === 'string' ? { location: safeText(item.location, 300) } : {}),
          ...(typeof item.htmlLink === 'string' && item.htmlLink.startsWith('https://www.google.com/calendar/')
            ? { htmlLink: item.htmlLink.slice(0, 2048) }
            : {}),
        }];
      }),
    };
  }

  async createCalendarEvent(userId: string, input: {
    idempotencyKey: string;
    tripId: string;
    summary: string;
    startAt: string;
    endAt: string;
    location?: string;
  }) {
    const summary = input.summary.trim();
    const location = input.location?.trim() || null;
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    if (!/^[0-9A-Za-z._:-]{16,64}$/.test(input.idempotencyKey) ||
        !summary || summary.length > 160 || (location && location.length > 300) ||
        Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
      throw new BadRequestException('Calendar event details are invalid.');
    }
    const trip = await this.prisma.trip.findFirst({
      where: { id: input.tripId, userId },
      select: { id: true, name: true },
    });
    if (!trip) throw new NotFoundException('Selected trip is unavailable.');

    const requestHash = hashValue(JSON.stringify([
      trip.id, summary, startAt.toISOString(), endAt.toISOString(), location,
    ]));
    const existing = await this.prisma.googleCalendarWrite.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } },
    });
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictException('This idempotency key was already used for a different calendar event.');
      }
      return { eventId: existing.googleEventId, tripId: existing.tripId, created: false };
    }

    const token = await this.getAccessToken(userId, 'calendar');
    const googleEventId = hashValue(`${userId}:${input.idempotencyKey}`).slice(0, 40);
    const event = {
      id: googleEventId,
      summary,
      description: `TerraQuest trip: ${trip.name}`,
      start: { dateTime: startAt.toISOString() },
      end: { dateTime: endAt.toISOString() },
      ...(location ? { location } : {}),
      extendedProperties: { private: { terraQuestTripId: trip.id } },
    };
    const eventUrl = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(googleEventId)}`;
    const response = await this.request(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(event),
      },
    );
    let providerEvent: unknown;
    if (response.status === 409) {
      providerEvent = await this.googleJson(eventUrl, {
        headers: { Authorization: `Bearer ${token}` },
      }, 'Google Calendar event');
    } else {
      providerEvent = await this.readJson(response, 'Google Calendar event');
      if (!response.ok) {
        throw new ServiceUnavailableException('Google Calendar could not create the event. Reconnect and retry.');
      }
    }
    if (!isRecord(providerEvent) || providerEvent.id !== googleEventId ||
        providerEvent.summary !== summary || !isRecord(providerEvent.start) || !isRecord(providerEvent.end) ||
        typeof providerEvent.start.dateTime !== 'string' ||
        new Date(providerEvent.start.dateTime).getTime() !== startAt.getTime() ||
        typeof providerEvent.end.dateTime !== 'string' ||
        new Date(providerEvent.end.dateTime).getTime() !== endAt.getTime() ||
        (location ? providerEvent.location !== location : Boolean(providerEvent.location)) ||
        !isRecord(providerEvent.extendedProperties) ||
        !isRecord(providerEvent.extendedProperties.private) ||
        providerEvent.extendedProperties.private.terraQuestTripId !== trip.id) {
      throw new ConflictException('The idempotent Google Calendar event already exists with different details.');
    }
    try {
      await this.prisma.googleCalendarWrite.create({
        data: {
          userId,
          tripId: trip.id,
          idempotencyKey: input.idempotencyKey,
          requestHash,
          googleEventId,
          summary,
          startAt,
          endAt,
          location,
        },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      const concurrent = await this.prisma.googleCalendarWrite.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } },
      });
      if (!concurrent || concurrent.requestHash !== requestHash) {
        throw new ConflictException('This idempotency key was used for a different calendar event.');
      }
    }
    return { eventId: googleEventId, tripId: trip.id, created: true };
  }

  async backupToDrive(userId: string, confirmed: boolean) {
    if (!confirmed) throw new BadRequestException('Explicit confirmation is required before uploading a Drive backup.');
    const token = await this.getAccessToken(userId, 'drive');
    const [trips, expenses, savedPlaces, journalEntries] = await Promise.all([
      this.prisma.trip.findMany({ where: { userId }, include: { activities: { orderBy: { position: 'asc' } } } }),
      this.prisma.expense.findMany({ where: { userId } }),
      this.prisma.savedPlace.findMany({ where: { userId } }),
      this.prisma.travelJournalEntry.findMany({ where: { userId } }),
    ]);
    const snapshot = { format: 'terraquest-backup', version: 1, userId, exportedAt: new Date().toISOString(), trips, expenses, savedPlaces, journalEntries };
    const contents = JSON.stringify(snapshot);
    if (Buffer.byteLength(contents, 'utf8') > maximumSnapshotBytes) {
      throw new BadRequestException('The travel backup exceeds the supported size limit.');
    }
    const boundary = `terraquest_${randomBytes(18).toString('hex')}`;
    const metadata = JSON.stringify({
      name: `terraquest-backup-${new Date().toISOString().slice(0, 10)}.json`,
      mimeType: 'application/json',
      parents: ['appDataFolder'],
    });
    const body = [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${contents}\r\n`,
      `--${boundary}--`,
    ].join('');
    const result = await this.googleJson(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      },
      'Google Drive backup',
    );
    if (!isRecord(result) || typeof result.id !== 'string') {
      throw new ServiceUnavailableException('Google Drive did not confirm the backup.');
    }
    return { fileId: result.id, name: safeText(result.name), createdTime: safeText(result.createdTime, 50) };
  }

  async restoreFromDrive(userId: string, fileId: string, confirmed: boolean) {
    if (!confirmed) throw new BadRequestException('Explicit confirmation is required before restoring a Drive backup.');
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(fileId)) throw new BadRequestException('Drive backup file id is invalid.');
    const token = await this.getAccessToken(userId, 'drive');
    const metadata = await this.googleJson(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,parents,size`,
      { headers: { Authorization: `Bearer ${token}` } },
      'Google Drive restore',
    );
    if (!isRecord(metadata) || !Array.isArray(metadata.parents) ||
        !metadata.parents.includes('appDataFolder') || metadata.mimeType !== 'application/json' ||
        !Number.isFinite(Number(metadata.size)) || Number(metadata.size) > maximumSnapshotBytes) {
      throw new BadRequestException('The selected file is not a supported TerraQuest appData backup.');
    }
    const snapshot = await this.googleJson(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } },
      'Google Drive restore',
    );
    if (!isRecord(snapshot) || snapshot.format !== 'terraquest-backup' || snapshot.version !== 1 ||
        snapshot.userId !== userId ||
        !Array.isArray(snapshot.trips) || !Array.isArray(snapshot.expenses) ||
        !Array.isArray(snapshot.savedPlaces) || !Array.isArray(snapshot.journalEntries) ||
        snapshot.trips.length > 1000 || snapshot.expenses.length > 5000 ||
        snapshot.savedPlaces.length > 2000 || snapshot.journalEntries.length > 2000 ||
        Buffer.byteLength(JSON.stringify(snapshot), 'utf8') > maximumSnapshotBytes) {
      throw new BadRequestException('The selected backup is invalid or belongs to a different account.');
    }
    const snapshotTrips = snapshot.trips as unknown[];
    const snapshotExpenses = snapshot.expenses as unknown[];
    const snapshotPlaces = snapshot.savedPlaces as unknown[];
    const snapshotJournalEntries = snapshot.journalEntries as unknown[];
    const restored = await this.prisma.$transaction(async transaction => {
      const restoredTripIds = new Map<string, string>();
      const trips: Prisma.TripCreateManyInput[] = [];
      const activityRows: Prisma.TripActivityCreateManyInput[] = [];
      const expenses: Prisma.ExpenseCreateManyInput[] = [];
      let tripActivities = 0;
      for (const rawTrip of snapshotTrips) {
        if (!isRecord(rawTrip) || !Array.isArray(rawTrip.activities) || rawTrip.activities.length > 500) {
          throw new BadRequestException('The selected backup contains an invalid trip.');
        }
        const sourceId = requiredText(rawTrip.id, 100);
        const name = requiredText(rawTrip.name, 120);
        const startDate = validDate(rawTrip.startDate);
        const endDate = validDate(rawTrip.endDate);
        const budget = validDecimal(rawTrip.budget);
        const currency = requiredText(rawTrip.currency, 3);
        const travellers = rawTrip.travellers;
        const countryCodes = rawTrip.countryCodes;
        if (!sourceId || !name || !startDate || !endDate || startDate > endDate ||
            !budget || !currency || !/^[A-Za-z]{3}$/.test(currency) ||
            !Number.isInteger(travellers) || (travellers as number) < 1 || (travellers as number) > 50 ||
            !Array.isArray(countryCodes) || countryCodes.length > 100 ||
            countryCodes.some(code => typeof code !== 'string' || code.length > 3)) {
          throw new BadRequestException('The selected backup contains an invalid trip.');
        }
        if (restoredTripIds.has(sourceId)) throw new BadRequestException('The selected backup contains duplicate trips.');
        if (typeof rawTrip.notes !== 'string' || rawTrip.notes.length > 20_000) {
          throw new BadRequestException('The selected backup contains an invalid trip note.');
        }
        const parsedActivities = rawTrip.activities.map((rawActivity, index) => {
          if (!isRecord(rawActivity)) throw new BadRequestException('The selected backup contains an invalid trip activity.');
          const title = requiredText(rawActivity.title, 160);
          const day = rawActivity.day;
          const position = rawActivity.position;
          const notes = typeof rawActivity.notes === 'string' ? rawActivity.notes : '';
          if (!title || !Number.isInteger(day) || (day as number) < 0 ||
              !Number.isInteger(position) || (position as number) < 0 ||
              typeof rawActivity.completed !== 'boolean' || notes.length > 10_000 ||
              (rawActivity.clientId !== undefined && rawActivity.clientId !== null &&
                (!requiredText(rawActivity.clientId, 100)))) {
            throw new BadRequestException('The selected backup contains an invalid trip activity.');
          }
          return {
            clientId: requiredText(rawActivity.clientId, 100) ?? randomUUID(),
            day: day as number,
            title,
            completed: rawActivity.completed,
            position: position as number,
            notes,
          };
        });
        if (new Set(parsedActivities.map(activity => activity.position)).size !== parsedActivities.length ||
            new Set(parsedActivities.map(activity => activity.clientId)).size !== parsedActivities.length) {
          throw new BadRequestException('The selected backup contains duplicate trip activities.');
        }
        const newTripId = randomUUID();
        restoredTripIds.set(sourceId, newTripId);
        trips.push({
          id: newTripId,
          userId,
          name,
          countryCodes: countryCodes as string[],
          startDate,
          endDate,
          travellers: travellers as number,
          budget,
          currency: currency.toUpperCase(),
          accommodation: jsonObject(rawTrip.accommodation),
          transport: jsonObject(rawTrip.transport),
          notes: rawTrip.notes,
        });
        activityRows.push(...parsedActivities.map(activity => ({ ...activity, tripId: newTripId })));
        tripActivities += parsedActivities.length;
      }
      if (trips.length) await transaction.trip.createMany({ data: trips });
      if (activityRows.length) await transaction.tripActivity.createMany({ data: activityRows });

      for (const rawExpense of snapshotExpenses) {
        if (!isRecord(rawExpense)) throw new BadRequestException('The selected backup contains an invalid expense.');
        const amount = validDecimal(rawExpense.amount);
        const category = requiredText(rawExpense.category, 40);
        const currency = requiredText(rawExpense.currency, 3);
        const description = requiredText(rawExpense.description, 240);
        const spentAt = validDate(rawExpense.spentAt);
        if (!amount || !category || !currency || !/^[A-Za-z]{3}$/.test(currency) || !description || !spentAt) {
          throw new BadRequestException('The selected backup contains an invalid expense.');
        }
        const sourceTripId = typeof rawExpense.tripId === 'string' ? rawExpense.tripId : '';
        const tripId = sourceTripId ? restoredTripIds.get(sourceTripId) : null;
        const receiptUrl = rawExpense.receiptUrl === null || rawExpense.receiptUrl === undefined
          ? null
          : typeof rawExpense.receiptUrl === 'string' && rawExpense.receiptUrl.length <= 2048
            ? rawExpense.receiptUrl
            : null;
        if ((sourceTripId && !tripId) ||
            (rawExpense.receiptUrl !== null && rawExpense.receiptUrl !== undefined && receiptUrl === null)) {
          throw new BadRequestException('The selected backup contains an invalid expense link.');
        }
        expenses.push({
          userId,
          category,
          amount,
          currency: currency.toUpperCase(),
          description,
          spentAt,
          receiptUrl,
          tripId,
        });
      }
      if (expenses.length) await transaction.expense.createMany({ data: expenses });

      const places = snapshotPlaces.map((rawPlace: unknown) => {
        if (!isRecord(rawPlace)) throw new BadRequestException('The selected backup contains an invalid saved place.');
        const name = requiredText(rawPlace.name, 160);
        const category = requiredText(rawPlace.category, 40);
        const latitude = rawPlace.latitude;
        const longitude = rawPlace.longitude;
        const address = rawPlace.address === null || rawPlace.address === undefined
          ? null
          : typeof rawPlace.address === 'string' && rawPlace.address.length <= 320
            ? rawPlace.address
            : null;
        const savedAt = rawPlace.savedAt === null || rawPlace.savedAt === undefined
          ? null
          : validDate(rawPlace.savedAt);
        const rating = rawPlace.rating === null || rawPlace.rating === undefined ? null : rawPlace.rating;
        if (!name || !category || typeof latitude !== 'number' || !Number.isFinite(latitude) ||
            latitude < -90 || latitude > 90 || typeof longitude !== 'number' || !Number.isFinite(longitude) ||
            longitude < -180 || longitude > 180 ||
            (rating !== null && (typeof rating !== 'number' || !Number.isFinite(rating) || rating < 0 || rating > 5)) ||
            (rawPlace.address !== null && rawPlace.address !== undefined && address === null) ||
            (rawPlace.savedAt !== null && rawPlace.savedAt !== undefined && savedAt === null)) {
          throw new BadRequestException('The selected backup contains an invalid saved place.');
        }
        return {
          userId,
          name,
          category,
          address,
          latitude,
          longitude,
          rating,
          ...(savedAt ? { savedAt } : {}),
        };
      });
      const restoredPlaces = places.length
        ? await transaction.savedPlace.createMany({ data: places, skipDuplicates: true })
        : { count: 0 };

      const journalEntries = snapshotJournalEntries.map((rawEntry: unknown) => {
        if (!isRecord(rawEntry)) throw new BadRequestException('The selected backup contains an invalid journal entry.');
        const title = requiredText(rawEntry.title, 160);
        const body = typeof rawEntry.body === 'string' && rawEntry.body.length <= 100_000 ? rawEntry.body : null;
        const visitedAt = validDate(rawEntry.visitedAt);
        const countryCode = typeof rawEntry.countryCode === 'string' && rawEntry.countryCode.length <= 3
          ? rawEntry.countryCode
          : null;
        const latitude = rawEntry.latitude === null || rawEntry.latitude === undefined ? null : rawEntry.latitude;
        const longitude = rawEntry.longitude === null || rawEntry.longitude === undefined ? null : rawEntry.longitude;
        if (!title || body === null || !visitedAt ||
            (latitude !== null && (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90)) ||
            (longitude !== null && (typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180))) {
          throw new BadRequestException('The selected backup contains an invalid journal entry.');
        }
        return { userId, title, body, visitedAt, countryCode, latitude, longitude };
      });
      const restoredJournalEntries = journalEntries.length
        ? await transaction.travelJournalEntry.createMany({ data: journalEntries })
        : { count: 0 };
      return {
        trips: restoredTripIds.size,
        activities: tripActivities,
        expenses: expenses.length,
        savedPlaces: restoredPlaces.count,
        journalEntries: restoredJournalEntries.count,
      };
    });
    return { confirmed: true, restored };
  }

  async gmailBookingPreview(userId: string, consent: boolean) {
    if (!consent) throw new BadRequestException('Explicit consent is required before reading Gmail booking messages.');
    const token = await this.getAccessToken(userId, 'gmail');
    const list = await this.googleJson(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&q=newer_than%3A30d%20%7Bflight%20hotel%20reservation%20booking%20itinerary%7D',
      { headers: { Authorization: `Bearer ${token}` } },
      'Gmail booking preview',
    );
    const messages = isRecord(list) && Array.isArray(list.messages) ? list.messages.slice(0, 10) : [];
    const previews = await Promise.all(messages.flatMap(message => {
      if (!isRecord(message) || typeof message.id !== 'string') return [];
      const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(message.id)}` +
        '?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date';
      return [this.googleJson(url, { headers: { Authorization: `Bearer ${token}` } }, 'Gmail booking preview')
        .then(result => {
          if (!isRecord(result)) return null;
          const headers = isRecord(result.payload) && Array.isArray(result.payload.headers) ? result.payload.headers : [];
          const header = (name: string) => {
            const found = headers.find(value => isRecord(value) && typeof value.name === 'string' &&
              value.name.toLowerCase() === name.toLowerCase());
            return isRecord(found) ? safeText(found.value, 300) : '';
          };
          return {
            id: safeText(result.id, 256),
            subject: header('Subject'),
            from: header('From'),
            date: header('Date'),
            snippet: safeText(result.snippet, 500),
          };
        })];
    }));
    return { consented: true, messages: previews.filter(Boolean) };
  }

  async importGmailBooking(userId: string, input: { messageId: string; tripId: string; confirm: boolean }) {
    if (!input.confirm) {
      throw new BadRequestException('Explicit confirmation is required to import a selected Gmail message.');
    }
    const trip = await this.prisma.trip.findFirst({
      where: { id: input.tripId, userId },
      select: { id: true },
    });
    if (!trip) throw new NotFoundException('Selected trip is unavailable.');
    const existing = await this.prisma.gmailBookingRecord.findUnique({
      where: { userId_gmailMessageId: { userId, gmailMessageId: input.messageId } },
    });
    if (existing) {
      if (existing.tripId !== trip.id) {
        throw new ConflictException('This Gmail message was already imported into another trip.');
      }
      return { imported: false, record: existing };
    }

    const token = await this.getAccessToken(userId, 'gmail');
    const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(input.messageId)}` +
      '?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date';
    const message = await this.googleJson(url, {
      headers: { Authorization: `Bearer ${token}` },
    }, 'Gmail booking import');
    if (!isRecord(message) || message.id !== input.messageId) {
      throw new BadGatewayException('Gmail did not return the selected message.');
    }
    const headers = isRecord(message.payload) && Array.isArray(message.payload.headers) ? message.payload.headers : [];
    const header = (name: string) => {
      const found = headers.find(value => isRecord(value) && typeof value.name === 'string' &&
        value.name.toLowerCase() === name.toLowerCase());
      return isRecord(found) ? safeText(found.value, 500) : '';
    };
    const recordData = {
      userId,
      tripId: trip.id,
      gmailMessageId: input.messageId,
      subject: header('Subject'),
      from: header('From'),
      messageDate: header('Date').slice(0, 100),
      snippet: safeText(message.snippet, 1000),
    };
    try {
      const record = await this.prisma.gmailBookingRecord.create({ data: recordData });
      return { imported: true, record };
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      const concurrent = await this.prisma.gmailBookingRecord.findUnique({
        where: { userId_gmailMessageId: { userId, gmailMessageId: input.messageId } },
      });
      if (!concurrent || concurrent.tripId !== trip.id) {
        throw new ConflictException('This Gmail message was imported into a different trip.');
      }
      return { imported: false, record: concurrent };
    }
  }

  listGmailBookingRecords(userId: string) {
    return this.prisma.gmailBookingRecord.findMany({
      where: { userId },
      orderBy: { reviewedAt: 'desc' },
      include: { trip: { select: { id: true, name: true } } },
    });
  }

  async completeSignIn(completionToken: string) {
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(completionToken)) {
      throw new UnauthorizedException('Google sign-in completion is invalid or expired.');
    }
    const tokenHash = hashOAuthState(completionToken);
    const pending = await this.prisma.googleAuthCompletion.findUnique({ where: { tokenHash } });
    if (!pending) return null;
    if (pending.expiresAt.getTime() <= Date.now()) {
      await this.prisma.googleAuthCompletion.deleteMany({ where: { tokenHash } });
      throw new UnauthorizedException('Google sign-in completion is invalid or expired.');
    }
    const consumed = await this.prisma.googleAuthCompletion.deleteMany({
      where: { tokenHash, expiresAt: { gt: new Date() } },
    });
    if (consumed.count !== 1) throw new UnauthorizedException('Google sign-in completion is invalid or expired.');
    return JSON.parse(decryptGoogleSecret(pending.encryptedPayload, this.encryptionKey())) as {
      user: { id: string; email: string; fullName: string };
      accessToken: string;
      refreshToken: string;
    };
  }

  webAuthOrigin(): string {
    const value = this.config.get<string>('GOOGLE_AUTH_WEB_ORIGIN');
    let parsed: URL;
    try {
      parsed = new URL(value ?? '');
    } catch {
      throw new ServiceUnavailableException('GOOGLE_AUTH_WEB_ORIGIN must be the exact web app origin.');
    }
    const localHttp = parsed.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
    if ((!localHttp && parsed.protocol !== 'https:') ||
        parsed.origin !== value || parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new ServiceUnavailableException(
        'GOOGLE_AUTH_WEB_ORIGIN must be an exact HTTPS origin (HTTP is allowed only on localhost).',
      );
    }
    return parsed.origin;
  }

  private async completeGoogleSignIn(
    pending: OAuthState,
    code: string | undefined,
    providerError: string | undefined,
    userAgent: string | undefined,
  ) {
    if (providerError) {
      const error = providerError === 'access_denied' ? 'consent_denied' : 'authorization_failed';
      throw new BadRequestException(`Google sign-in was not completed (${error}).`);
    }
    if (!code || code.length > 2048 || !pending.encryptedNonce) {
      throw new BadRequestException('Google did not return a valid sign-in authorization response.');
    }
    const redirectUri = validateGoogleRedirectUri(this.config.get<string>('GOOGLE_OAUTH_REDIRECT_URI'));
    const key = this.encryptionKey();
    const verifier = decryptGoogleSecret(pending.encryptedVerifier, key);
    const nonce = decryptGoogleSecret(pending.encryptedNonce, key);
    const tokens = await this.exchangeCode(code, verifier, redirectUri);
    if (!tokens.id_token) throw new BadGatewayException('Google did not return a verified identity token.');
    const tokenInfo = await this.googleJson(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`,
      { method: 'GET' },
      'Google identity verification',
    );
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (!isRecord(tokenInfo) ||
        tokenInfo.aud !== this.clientId() ||
        !['accounts.google.com', 'https://accounts.google.com'].includes(String(tokenInfo.iss)) ||
        typeof tokenInfo.exp !== 'string' || !/^\d+$/.test(tokenInfo.exp) ||
        Number(tokenInfo.exp) <= nowSeconds ||
        tokenInfo.nonce !== nonce ||
        typeof tokenInfo.sub !== 'string' || !tokenInfo.sub ||
        typeof tokenInfo.email !== 'string' ||
        !(tokenInfo.email_verified === true || tokenInfo.email_verified === 'true') ||
        !/^[^@\s]{1,200}@[^@\s]{1,120}$/.test(tokenInfo.email)) {
      throw new UnauthorizedException('Google identity verification failed.');
    }
    const email = tokenInfo.email.toLowerCase().slice(0, 320);
    const fullName = safeText(tokenInfo.name, 120) || 'TerraQuest explorer';
    const session = await this.auth.loginWithGoogle({
      sub: tokenInfo.sub.slice(0, 255),
      email,
      fullName,
    }, userAgent);
    const publicSession = {
      user: session.user,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      refreshExpiresAt: session.refreshExpiresAt.toISOString(),
    };

    if (pending.nativeClient) {
      if (!pending.completionHash) {
        await this.auth.logout(session.sessionId);
        throw new UnauthorizedException('Google sign-in completion is invalid or expired.');
      }
      await this.prisma.googleAuthCompletion.create({
        data: {
          tokenHash: pending.completionHash,
          encryptedPayload: encryptGoogleSecret(JSON.stringify(publicSession), key),
          expiresAt: new Date(Date.now() + 5 * 60_000),
          userId: session.user.id,
        },
      });
      return { flow: 'signin', nativeClient: true, completed: true };
    }
    return { flow: 'signin', nativeClient: false, session: publicSession };
  }

  private async getAccessToken(userId: string, integration: GoogleIntegration): Promise<string> {
    this.assertIntegration(integration);
    const connection = await this.prisma.googleConnection.findUnique({
      where: { userId_integration: { userId, integration } },
    }) as GoogleConnection | null;
    if (!connection) throw new ForbiddenException(`Connect Google ${integrationNames[integration]} before using this feature.`);
    if (!connection.scopes.includes(apiScopes[integration])) {
      throw new ForbiddenException(`Google ${integrationNames[integration]} permission is not available.`);
    }
    const key = this.encryptionKey();
    if (connection.accessTokenExpiresAt.getTime() > Date.now() + 60_000) {
      return decryptGoogleSecret(connection.encryptedAccessToken, key);
    }
    if (!connection.encryptedRefreshToken) {
      throw new UnauthorizedException(`Google ${integrationNames[integration]} access expired; reconnect the integration.`);
    }
    const refreshToken = decryptGoogleSecret(connection.encryptedRefreshToken, key);
    const response = await this.tokenRequest({
      client_id: this.clientId(),
      client_secret: this.clientSecret(),
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    if (!response.access_token) throw new ServiceUnavailableException(`Google ${integrationNames[integration]} token refresh failed.`);
    const expiresIn = Number.isInteger(response.expires_in) && (response.expires_in as number) > 0
      ? Math.min(response.expires_in as number, 86_400)
      : 3600;
    await this.prisma.googleConnection.update({
      where: { id: connection.id, userId },
      data: {
        encryptedAccessToken: encryptGoogleSecret(response.access_token, key),
        accessTokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
        ...(response.refresh_token
          ? { encryptedRefreshToken: encryptGoogleSecret(response.refresh_token, key) }
          : {}),
      },
    });
    return response.access_token;
  }

  private async consumeState(state: string): Promise<OAuthState> {
    const stateHash = hashOAuthState(state);
    const pending = await this.prisma.googleOAuthState.findUnique({ where: { stateHash } }) as OAuthState | null;
    if (!pending || pending.expiresAt.getTime() <= Date.now()) {
      await this.prisma.googleOAuthState.deleteMany({ where: { stateHash } });
      throw new UnauthorizedException('Google authorization state is invalid or expired.');
    }
    const result = await this.prisma.googleOAuthState.deleteMany({
      where: { stateHash, expiresAt: { gt: new Date() } },
    });
    if (result.count !== 1) throw new UnauthorizedException('Google authorization state is invalid or expired.');
    return pending;
  }

  private async exchangeCode(code: string, verifier: string, redirectUri: string): Promise<OAuthTokens> {
    const response = await this.tokenRequest({
      code,
      client_id: this.clientId(),
      client_secret: this.clientSecret(),
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    });
    if (!response.access_token) throw new BadGatewayException('Google token exchange did not return an access token.');
    return response;
  }

  private async fetchUserInfo(accessToken: string): Promise<{ sub: string; email: string }> {
    const response = await this.googleJson(
      'https://openidconnect.googleapis.com/v1/userinfo',
      { headers: { Authorization: `Bearer ${accessToken}` } },
      'Google account verification',
    );
    if (!isRecord(response) || typeof response.sub !== 'string' || !response.sub ||
        typeof response.email !== 'string' || response.email_verified !== true ||
        !/^[^@\s]{1,200}@[^@\s]{1,120}$/.test(response.email)) {
      throw new BadGatewayException('Google account identity could not be verified.');
    }
    return { sub: response.sub.slice(0, 255), email: response.email.toLowerCase().slice(0, 320) };
  }

  private async revoke(token: string): Promise<void> {
    const body = new URLSearchParams({ token });
    const response = await this.request('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!response.ok) throw new ServiceUnavailableException('Google token revocation failed; the integration remains linked.');
  }

  private async tokenRequest(values: Record<string, string>): Promise<OAuthTokens> {
    const response = await this.request('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(values).toString(),
    });
    const body = await this.readJson(response, 'Google OAuth');
    if (!response.ok || !isRecord(body)) {
      throw new ServiceUnavailableException('Google OAuth request failed. Check OAuth configuration and try again.');
    }
    if (body.error) {
      throw new BadRequestException('Google OAuth authorization was rejected.');
    }
    return body as unknown as OAuthTokens;
  }

  private async googleJson(url: string, init: RequestInit, provider: string): Promise<unknown> {
    const response = await this.request(url, init);
    const body = await this.readJson(response, provider);
    if (!response.ok) {
      throw new ServiceUnavailableException(`${provider} request failed. Reconnect Google and retry.`);
    }
    return body;
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const configuredTimeout = Number(this.config.get<string>('GOOGLE_API_TIMEOUT_MS', '12000'));
    const timeoutMs = Number.isInteger(configuredTimeout) && configuredTimeout >= 1000 && configuredTimeout <= 30000
      ? configuredTimeout
      : 12000;
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new ServiceUnavailableException('Google request timed out.');
      }
      throw new ServiceUnavailableException('Google is temporarily unavailable.');
    }
  }

  private async readJson(response: Response, provider: string): Promise<unknown> {
    try {
      return await response.json();
    } catch {
      if (!response.ok) throw new ServiceUnavailableException(`${provider} request failed.`);
      throw new BadGatewayException(`${provider} returned an invalid response.`);
    }
  }

  private oauthConfiguration() {
    this.clientId();
    this.clientSecret();
    this.encryptionKey();
  }

  private clientId(): string {
    const value = this.config.get<string>('GOOGLE_OAUTH_CLIENT_ID');
    if (!value) throw new ServiceUnavailableException('Google OAuth client is not configured.');
    return value;
  }

  private clientSecret(): string {
    const value = this.config.get<string>('GOOGLE_OAUTH_CLIENT_SECRET');
    if (!value) throw new ServiceUnavailableException('Google OAuth client is not configured.');
    return value;
  }

  private encryptionKey(): string | undefined {
    return this.config.get<string>('GOOGLE_TOKEN_ENCRYPTION_KEY');
  }

  private assertIntegration(integration: string): asserts integration is GoogleIntegration {
    if (!isIntegration(integration)) throw new BadRequestException('Google integration is not supported.');
  }
}
