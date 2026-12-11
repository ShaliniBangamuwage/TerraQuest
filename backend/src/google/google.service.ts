import { ConfigService } from '@nestjs/config';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';

export type NearbyPlace = {
  id: string;
  name: string;
  category: string;
  address?: string;
  latitude: number;
  longitude: number;
  rating?: number;
  mapsUrl: string;
};

@Injectable()
export class GoogleService {
  constructor(private readonly config: ConfigService) {}

  async nearbyPlaces(latitude: number, longitude: number, category = 'tourist_attraction') {
    const apiKey = this.config.get<string>('GOOGLE_PLACES_API_KEY');
    if (!apiKey) throw new ServiceUnavailableException('Google Places is not configured.');
    const type = category === 'public_transport' ? 'transit_station' : category;
    const response = await fetch(`https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${latitude},${longitude}&radius=5000&type=${encodeURIComponent(type)}&key=${encodeURIComponent(apiKey)}`);
    if (!response.ok) throw new ServiceUnavailableException('Google Places is temporarily unavailable.');
    const data = await response.json() as {
      status?: string;
      results?: Array<{ place_id: string; name: string; vicinity?: string; rating?: number; types?: string[]; geometry?: { location?: { lat: number; lng: number } } }>;
    };
    if (data.status && data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
      throw new ServiceUnavailableException('Google Places could not complete this request.');
    }
    return (data.results ?? []).slice(0, 30).map(place => ({
      id: place.place_id,
      name: place.name,
      category,
      address: place.vicinity,
      latitude: place.geometry?.location?.lat ?? latitude,
      longitude: place.geometry?.location?.lng ?? longitude,
      rating: place.rating,
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.name} ${place.vicinity ?? ''}`)}`,
    })) satisfies NearbyPlace[];
  }

  async route(origin: string, destination: string, mode: 'walking' | 'driving') {
    const apiKey = this.config.get<string>('GOOGLE_ROUTES_API_KEY') ?? this.config.get<string>('GOOGLE_PLACES_API_KEY');
    if (!apiKey) throw new ServiceUnavailableException('Google Routes is not configured.');
    const response = await fetch(`https://maps.googleapis.com/maps/api/directions/json?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&mode=${mode}&key=${encodeURIComponent(apiKey)}`);
    if (!response.ok) throw new ServiceUnavailableException('Google Routes is temporarily unavailable.');
    const data = await response.json() as {
      status?: string;
      routes?: Array<{ legs?: Array<{ distance?: { text: string }; duration?: { text: string } }> }>;
    };
    if (data.status && data.status !== 'OK') throw new ServiceUnavailableException('A route could not be found.');
    const leg = data.routes?.[0]?.legs?.[0];
    return {
      distanceText: leg?.distance?.text ?? null,
      durationText: leg?.duration?.text ?? null,
      mapsUrl: `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=${mode}`,
    };
  }

  async translate(text: string, source: string, target: string) {
    const apiKey = this.config.get<string>('GOOGLE_TRANSLATE_API_KEY');
    if (!apiKey) throw new ServiceUnavailableException('Google Translation is not configured.');
    const response = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, source: source || undefined, target, format: 'text' }),
    });
    if (!response.ok) throw new ServiceUnavailableException('Translation is temporarily unavailable.');
    const data = await response.json() as { data?: { translations?: Array<{ translatedText?: string }> } };
    const translatedText = data.data?.translations?.[0]?.translatedText;
    if (!translatedText) throw new ServiceUnavailableException('No translation was returned.');
    return { translatedText };
  }

  oauthStatus() {
    const providers = {
      calendar: Boolean(this.config.get<string>('GOOGLE_OAUTH_CLIENT_ID') && this.config.get<string>('GOOGLE_OAUTH_CLIENT_SECRET')),
      drive: Boolean(this.config.get<string>('GOOGLE_OAUTH_CLIENT_ID') && this.config.get<string>('GOOGLE_OAUTH_CLIENT_SECRET')),
      signIn: Boolean(this.config.get<string>('GOOGLE_WEB_CLIENT_ID')),
      gmailImport: Boolean(this.config.get<string>('GOOGLE_OAUTH_CLIENT_ID') && this.config.get<string>('GOOGLE_OAUTH_CLIENT_SECRET')),
    };
    return providers;
  }

  oauthStart(provider: 'calendar' | 'drive' | 'gmail', redirectUri: string, state: string) {
    const clientId = this.config.get<string>('GOOGLE_OAUTH_CLIENT_ID');
    if (!clientId) throw new ServiceUnavailableException('Google OAuth is not configured.');
    const scopes = {
      calendar: ['https://www.googleapis.com/auth/calendar.events'],
      drive: ['https://www.googleapis.com/auth/drive.appdata'],
      gmail: ['https://www.googleapis.com/auth/gmail.readonly'],
    }[provider];
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes.join(' '),
      state,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
    });
    return { authorizationUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, scopes };
  }
}
