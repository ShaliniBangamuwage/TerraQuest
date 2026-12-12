# TerraQuest Manual Setup

Google authentication is optional. It requires a Google OAuth client but does not require billing activation or a payment card. TerraQuest does not use Google Maps, Places, Calendar, Drive, or Gmail.

## Requirements

- Node.js 22.11 or newer and npm 10 or newer.
- Docker Desktop for the local PostgreSQL backend.
- Expo Go on the Android phone.
- Computer and phone connected to the same Wi-Fi for LAN mode.
- A custom Android development build (not Expo Go) if you want to test native Google sign-in.

## Start the backend

From the repository root, create local environment files and configure the backend:

```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```

In `backend\.env`, set `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `WEB_ORIGINS`. For local PostgreSQL use database `terraquest`, user `terraquest`, host `localhost`, and port `5432`; use the same local-only password in `DATABASE_URL` and `POSTGRES_PASSWORD`. Generate two separate JWT secrets with:

```powershell
openssl rand -base64 48
openssl rand -base64 48
```

Start the database and initialize the API:

```powershell
$env:POSTGRES_PASSWORD = '<same local database password>'
docker compose -f backend\docker-compose.yml up -d postgres
npm --prefix backend ci
npm --prefix backend run prisma:generate
npm --prefix backend run db:migrate:dev
npm run start:backend
```

Check `http://localhost:3000/api/health`; API documentation is at `http://localhost:3000/api/docs`. Keep the backend terminal open.

## Start on an Android phone with Expo Go

Find the development computer's LAN IPv4 address with `ipconfig`. Put the address in the root `.env` (do not use `localhost` for a physical phone):

```dotenv
EXPO_PUBLIC_API_URL=http://localhost:3000/api
EXPO_PUBLIC_NATIVE_API_URL=http://10.254.196.185:3000/api
EXPO_PUBLIC_AUTH_PROVIDER=backend
```

`EXPO_PUBLIC_API_URL` keeps web authentication cookies same-site. Set `EXPO_PUBLIC_NATIVE_API_URL` to the computer's current LAN IP for Expo Go; replace `10.254.196.185` if the address changes.

In a second terminal at the repository root:

```powershell
npm ci
npm start -- --go --lan
```

Scan the terminal QR code using Expo Go. If LAN discovery is blocked, use `npm start -- --go --tunnel`. Restart Expo after changing `.env`.

## Optional Google sign-in

Google sign-in is disabled until both the frontend and backend are configured. Email/password and DummyJSON authentication continue to work without Google credentials. Google sign-in creates a TerraQuest account the first time a verified Google identity is used. It does not silently connect a Google identity to an existing password account; the owner must use the existing account instead.

1. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project and configure the OAuth consent screen. Add the `openid`, `email`, and `profile` scopes. While the consent screen is in testing mode, add your Google account as a test user.
2. Create an OAuth client ID of type **Web application**. Add the Expo web origin `http://localhost:8081` and this authorized redirect URI:

   ```text
   http://localhost:8081/auth/callback
   ```

   If Expo Web uses a different host or port, register that exact origin and redirect URI and set `EXPO_PUBLIC_GOOGLE_REDIRECT_URI` to the registered URI.
3. Add the Web client ID to the root `.env` and backend `backend\.env`:

   ```dotenv
   # Root .env
   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<web-client-id>

   # backend\.env
   GOOGLE_CLIENT_IDS=<web-client-id>
   ```

   The backend accepts only configured client IDs, verifies Google ID-token signatures, audience, issuer and expiry, and requires Google's verified-email claim. Do not put a client secret or other private credentials in the Expo app.
4. Restart the backend and Expo. The button remains disabled unless the frontend client ID is present and `GET /api/auth/google/config` confirms that the same ID is allowed by the backend.
5. To test Google sign-in on Android, create an **Android** OAuth client in the same Google Cloud project for package name `com.terraquest.app` and the SHA-1 fingerprint of the development build's signing certificate. A local debug fingerprint can be read with:

   ```powershell
   keytool -keystore "$env:USERPROFILE\.android\debug.keystore" -list -v -alias androiddebugkey -storepass android -keypass android
   ```

   Build and run the native app from the repository root:

   ```powershell
   npx expo run:android
   ```

   The Google account picker is provided by the native Android sign-in SDK, which is not included in Expo Go. Continue using Expo Go for the existing email/password flow. The Android OAuth client and Web client must belong to the same Google Cloud project.

The backend stores the Google subject as a unique identity, keeps the Google profile photo URL with the TerraQuest account, and issues the same TerraQuest refresh-token session used by password sign-in. Logout revokes the TerraQuest session and clears the native Google account selection. Only authentication identity scopes are requested; no Google data APIs are enabled.

## Optional DummyJSON assignment authentication

To demonstrate the public DummyJSON login endpoint, change the root `.env` setting to:

```dotenv
EXPO_PUBLIC_AUTH_PROVIDER=dummyjson
```

Restart Expo and use the public sample account `emilys` / `emilyspass`. No API key is required. DummyJSON's `POST /users/add` registration endpoint is simulated and does not create persistent users; its returned user cannot subsequently sign in. DummyJSON access tokens are stored separately from TerraQuest backend tokens on native devices and are never sent to protected TerraQuest API routes. Backend-only features require `EXPO_PUBLIC_AUTH_PROVIDER=backend` and the configured API. Web DummyJSON sessions are not persisted because the browser provider has no secure token store.

## Free providers and optional credentials

No credentials are required for OpenStreetMap/Overpass nearby places, OSRM routes, Nominatim lookup, MyMemory translation, `.ics` calendar export, local JSON backup/restore, or external map-search links. These public services have availability and usage limits; offline/local fallbacks are used where implemented, and unavailable online results are not fabricated.

Optional server-side keys:

- `REST_COUNTRIES_API_KEY`: complete country catalogue; without it the provider may return only a sample.
- `PIXABAY_API_KEY`: server-hosted attributed photos and TerraReels media.
- `GROQ_API_KEY`: live TerraMind responses; offline fallback remains available.
- `FREESOUND_API_KEY`: optional CC0 reel soundtrack search; original video audio continues without it.

Set private provider keys only in `backend\.env`, never in a client `EXPO_PUBLIC_*` variable. Google Maps may be opened as an external navigation link without an API key.

## Manual submission checks

Capture genuine device screenshots for Login, Favourites, and offline mode; the repository currently has Explore, Atlas, and Japan-details screenshots only. Record the required short demo yourself. Also manually check Android sign-in/session restoration, foreground GPS permission and Live Radar, offline app restart/reconnect, local JSON import/export, and TerraReels playback. These have not been claimed as physical-device verified by the automated checks.

## Focused validation commands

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
