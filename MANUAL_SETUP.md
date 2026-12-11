# TerraQuest Manual Setup

TerraQuest does not require Google Cloud credentials, billing, OAuth consent or payment cards.

## Required local setup

1. Install Node.js 22.11 or newer, npm 10 or newer, Docker Desktop and Expo Go on the Android phone.
2. From the repository root:

   ```powershell
   Copy-Item .env.example .env
   Copy-Item backend\.env.example backend\.env
   notepad backend\.env
   ```

3. Set `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `WEB_ORIGINS` in `backend\.env`.
4. Generate independent JWT secrets:

   ```powershell
   openssl rand -base64 48
   openssl rand -base64 48
   ```

5. Apply the database migrations and start the backend:

   ```powershell
   npm --prefix backend run prisma:generate
   npm --prefix backend run db:migrate
   npm run start:backend
   ```

6. Start Expo for a phone on the same network:

   ```powershell
   $env:EXPO_PUBLIC_API_URL = 'http://<COMPUTER-LAN-IP>:3000/api'
   npm start -- --go --lan
   ```

   Use `ipconfig` to find the computer LAN IP. If LAN discovery is blocked, use `npm start -- --go --tunnel`.

## Free live providers

No API configuration is required for:

- OpenStreetMap/Overpass nearby-place discovery.
- OSRM walking and driving route estimates.
- Nominatim address-to-coordinate lookup.
- MyMemory text translation.
- External OpenStreetMap, Google Maps, Google Flights and Google Hotels navigation links.
- `.ics` calendar export.
- Local JSON backup and restore.

Provider availability and public usage limits are not guaranteed. TerraQuest keeps local records and shows unavailable states when the provider cannot answer. No provider result is fabricated.

## Optional media credentials

### Pixabay

Required only for server-hosted attributed country photos and TerraReels.

1. Create or sign in to a Pixabay account.
2. Open https://pixabay.com/api/docs/.
3. Copy the API key.
4. Set `PIXABAY_API_KEY` in `backend/.env`.
5. Restart the backend.

Verify `GET /api/media/reels` returns HTTP 200 and returns real attributed video items.

### Freesound CC0 audio

Optional. The reel can continue with original video audio without this credential.

1. Open https://freesound.org/apiv2/apply.
2. Apply for a token-based API credential.
3. Set `FREESOUND_API_KEY` in `backend/.env`.
4. Restart the backend.
5. Open TerraReels and select a CC0 soundtrack.

Verify the soundtrack route returns only CC0-licensed items. Freesound audio is streamed and is not claimed offline.

## Optional Groq AI

Live TerraMind generative responses require Groq.

1. Open https://console.groq.com/keys.
2. Create an API key.
3. Set `GROQ_API_KEY` in `backend/.env`.
4. Restart the backend.

Offline TerraMind still uses cached countries, trips, packs, places and phrases without this key.

## Optional REST Countries key

A personal key provides the complete catalogue. It is not required for a local sample catalogue.

Set `REST_COUNTRIES_API_KEY` in `backend/.env` if you obtain one from the provider used by the existing country service.

## Licensed offline maps

The app does not download Google Maps tiles or cache Pixabay videos. Offline map tiles require a separately licensed provider and a native development build.

No manual tile-provider action is required for the current Expo Go build.

## Physical Android verification

The following cannot be verified in a browser:

- Foreground GPS permission approval and denial.
- Live OpenStreetMap/Overpass place results.
- OSRM route estimates.
- Native local JSON import/export.
- TerraReels playback and CC0 audio.
- Expo Go LAN/tunnel connectivity.
- Offline restart persistence and reconnect synchronization.

## Final verification commands

```powershell
npm run typecheck
npm run lint
npm test -- --runInBand
npm --prefix backend run typecheck
npm --prefix backend test
npm --prefix backend run build
npx expo-doctor
npx expo export --platform android
```
