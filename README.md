# TerraQuest

**Discover without limits.**

TerraQuest is an offline-first global discovery and travel intelligence mobile application for IN3210 — Mobile Applications Development, University of Moratuwa.

- Index number: 234053C
- Assigned domain: Travel & Countries
- Compulsory twist: Offline-first
- Official bonus: persistent dark mode
- Submission deadline: 13 December 2026, 11:59 PM

## Platform

TerraQuest uses Expo SDK 58, React Native 0.88.2, and TypeScript. Its React Native source, feature structure, Git repository, assignment materials, and Android project are retained; there is no checked-in iOS project. The app can be opened in Expo Go for normal development. Features that require a native module outside Expo Go need a supported development build.

The existing Android SDK/NDK configuration was not changed by the Expo migration. Expo Go development does not use the local Android Gradle build.

## Development

Requirements: Node.js 22.11+, npm 10+, PostgreSQL 16 (or Docker Compose), and Expo Go for device testing.

```powershell
npm install
npm run typecheck
npm run lint
npm test -- --runInBand
npm start -- --web --port 8081
```

For the API, use a separate terminal:

```powershell
cd backend
Copy-Item .env.example .env
# Set POSTGRES_PASSWORD in this terminal before starting the database.
docker compose up -d postgres
npm ci
npm run prisma:generate
npm run db:migrate:dev
npm run start:dev
```

In the project root, `npm run dev:all` starts the API watcher and Expo Web together. It expects backend dependencies and a configured PostgreSQL database to be ready. Expo Web is served at `http://localhost:8081`; the API health endpoint is `http://localhost:3000/api/health`, and Swagger is at `http://localhost:3000/api/docs`.

For native Expo Go testing, set `EXPO_PUBLIC_API_URL` to `http://<computer-LAN-IP>:3000/api` before starting Expo, then scan its QR code on the same network. Never point a physical device at `localhost`. Use `npm start -- --tunnel` if the device cannot reach the development machine over LAN.

### Exact Expo Go commands on Android

1. Install the app and start from the project root:

```powershell
npm ci
Copy-Item .env.example .env
npm start -- --go --lan
```

2. Find the computer LAN IP in PowerShell:

```powershell
(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" }).IPAddress
```

Set `.env` to `EXPO_PUBLIC_API_URL=http://<computer-LAN-IP>:3000/api`, then restart Expo. Keep the phone and computer on the same Wi-Fi network, open Expo Go, and scan the QR code shown in the terminal.

If LAN mode cannot reach the phone, use:

```powershell
npm start -- --go --tunnel
```

## Architecture

- Redux Toolkit owns app-wide preferences, authenticated profile state, catalogue state and asynchronous request lifecycles.
- React Navigation provides typed stack and tab routes.
- Expo SQLite (native) and IndexedDB (web) provide durable country, user-scoped favourite and collection storage.
- Expo SecureStore keeps native access and refresh tokens outside Redux and the SQLite database. Web uses server-set HttpOnly cookies.
- AsyncStorage stores only non-sensitive, account-scoped preferences, the cached profile used to reopen that same account's local offline data, and local TerraMind history; it never stores tokens.
- Expo Network is the Expo Go-compatible connectivity adapter.
- The NestJS backend owns authentication, sessions, profile data and server-side TerraMind integration. It proxies REST Countries v5 reads for Expo Web and native builds, keeping the provider API key on the server and avoiding browser CORS failures. Groq credentials are backend-only.

See [docs/architecture.md](./docs/architecture.md), [docs/development-plan.md](./docs/development-plan.md), [docs/design-system.md](./docs/design-system.md), and [docs/assignment-compliance.md](./docs/assignment-compliance.md).
See [MANUAL_SETUP.md](./MANUAL_SETUP.md) for credential, OAuth, billing, and device setup steps.

## Implemented experience

- REST Countries discovery, search, region filters, country details, related-country navigation and comparison
- Persistent native SQLite/web IndexedDB country cache, favourites and collections
- Offline banners, cache hydration, reconnect refresh, retry states and account-scoped local data
- PostgreSQL-backed NestJS registration, login, refresh sessions, logout, profile, password change and account deletion
- Argon2id password hashing; native SecureStore tokens and web HttpOnly cookies
- Persistent account preferences and Neo-Expedition light/dark/system themes
- Online TerraMind conversation history and Groq tool-calling when configured; clearly labelled local fallback otherwise
- Four-tab Explore / TerraReels / Atlas / Profile navigation with a persistent floating TerraMind assistant and country/reel context
- Pixabay-backed, attributed destination photography and portrait travel videos; server-side 24-hour search caching and hosted image assets
- TerraReels preloads one upcoming video, deduplicates items across feed refreshes/pages, shows playback recovery states, and can stream optional Freesound CC0 sound previews when `FREESOUND_API_KEY` is configured
- Foreground Live Radar with Expo Location, reverse geocoding, Google Places/Routes adapters and Google Maps links; offline bookmarks retain only permitted Google Place IDs, not provider place details
- Offline trip planning, destination packs, reconnect mutation queues and an offline travel wallet with CSV export and cached daily currency reference rates
- Travel translator with optional Google Cloud Translation, text-to-speech and offline essential phrases
- Travel Guardian and a digital passport based on actual trips, favourites and offline diary entries

## Screenshots

| Explore | Atlas |
|---|---|
| ![TerraQuest Explore screen](./docs/screenshots/explore.png) | ![TerraQuest Atlas screen](./docs/screenshots/atlas.png) |

![Japan country details](./docs/screenshots/japan-details.png)

## Expo Go and native capabilities

Expo SQLite and SecureStore are included in Expo Go. Standard secure key-value storage is supported; SecureStore's biometric `requireAuthentication` flow has Expo Go limitations and would need to be validated in a development build. No Android/Gradle build is required for the current workflow.

## Backend configuration

Copy `backend/.env.example` to `backend/.env`. Configure `DATABASE_URL`, two distinct random JWT secrets of at least 32 characters, `WEB_ORIGINS`, and `REST_COUNTRIES_API_KEY` from the REST Countries dashboard. Optionally set `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_TIMEOUT_MS`, and `PIXABAY_API_KEY`. `PIXABAY_CACHE_DIR` can override the default ignored `backend/.cache/pixabay` media cache. Keep this file local; it is ignored by Git. Do not use `EXPO_PUBLIC_*` for secrets.

The Compose file starts a local PostgreSQL 16 instance. Before running it, set a local-only `POSTGRES_PASSWORD` in the shell and use matching credentials in `DATABASE_URL`. Then run `npm run prisma:generate` and `npm run db:migrate:dev` from `backend/`. For a deployed environment, use `npm run db:migrate` to apply checked-in migrations.

The frontend API base defaults to `http://localhost:3000/api`; set `EXPO_PUBLIC_API_URL` in the root environment for a different host. Web uses credentials-enabled CORS and cookies; add the exact Expo Web origin to `WEB_ORIGINS`. Expo Go on a physical device requires the development computer's LAN address instead of `localhost`.

### Optional Google travel integrations

Configure these server-only variables in `backend/.env`:

```text
GOOGLE_PLACES_API_KEY=
GOOGLE_ROUTES_API_KEY=
GOOGLE_TRANSLATE_API_KEY=
GOOGLE_OAUTH_CLIENT_ID=
GOOGLE_OAUTH_CLIENT_SECRET=
GOOGLE_OAUTH_REDIRECT_URI=
GOOGLE_TOKEN_ENCRYPTION_KEY=
```

Restrict each API key by its Google Cloud API and server IP when deploying. Live Radar and Routes return clear unavailable errors until Places/Routes credentials are configured. Google Cloud Translation uses the backend and is not sent to the Expo client. The app continues to work for local positioning, saved places, trips and offline phrases when provider credentials are absent.

### Google OAuth and API setup

- Google Cloud APIs: enable **Places API (New)**, **Routes API**, **Cloud Translation API**, and **Google Calendar API** only when the matching integration is used.
- Google OAuth 2.0: create one Web OAuth client for the fixed backend callback. This is account linking only; Google Sign-In is not implemented.
- Minimum scopes:
  - Account linking: `openid`, `email`
  - Calendar read-only: `https://www.googleapis.com/auth/calendar.events.readonly`
  - Drive backup: `https://www.googleapis.com/auth/drive.appdata`
  - Optional Gmail preview: `https://www.googleapis.com/auth/gmail.readonly`
- Restrict API keys:
  - Places/Routes: HTTP referrer restrictions are insufficient for mobile/native calls; use an Android app restriction with package and signing certificate, or keep server proxy keys restricted to server IPs.
  - Translation: restrict the key to the backend server IP or VPC, enable only Cloud Translation API.
  - OAuth client secrets must remain in `backend/.env` and never in `EXPO_PUBLIC_*` variables.
- Set `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, and `GOOGLE_TOKEN_ENCRYPTION_KEY`.
- Calendar `.ics` export and Google Calendar `render?action=TEMPLATE` links are available without OAuth. The linked Google Calendar API is read-only; Gmail displays a consented message preview but does not import bookings.

### Licensed offline maps

No Google Maps or Google-provided map tiles are cached. For a native development build, use **MapLibre Native** only with a provider whose terms permit offline tile storage, for example an explicitly licensed commercial tile provider or a suitable map service. Add provider attribution, tile caching limits and expiry. MapLibre is not part of Expo Go and requires `npx expo prebuild` and a development build. The current country/atlas experience remains functional without native map tiles.

Camera OCR requires a native development build and an OCR SDK; it is not claimed as available in Expo Go. OAuth account linking, Calendar read, Drive backup/restore and the optional Gmail preview require the configured backend Web client and explicit consent. See [MANUAL_SETUP.md](./MANUAL_SETUP.md) for exact configuration. Google Sign-In is not implemented.

Expo Web and native builds load the country catalogue through `GET /api/countries` and profiles through `GET /api/countries/:code`. The backend adapts REST Countries v5 responses to TerraQuest's country model, keeping its API key server-side. Both platforms use the existing country cache for offline access. The public REST Countries demo key returns only a sample record; a personal key is required for the complete catalogue.

Pixabay media is fetched only by the backend. `GET /api/media/photos?query=...` returns attributed metadata and local asset URLs; the first asset request downloads the image to the backend cache before serving it. Search results and image responses are cached for 24 hours. `GET /api/media/reels` returns portrait videos that play from Pixabay's permitted video URLs, with thumbnails hosted by the backend. The UI displays creator and Pixabay attribution. No Pixabay key is sent to Expo clients.

Optional TerraReels soundtracks use `GET /api/media/soundtracks?query=...`, backed by Freesound's token API. The backend accepts only Creative Commons Zero (CC0) results and keeps `FREESOUND_API_KEY` server-side. Preview audio streams from Freesound and is not cached or available offline. See [MANUAL_SETUP.md](./MANUAL_SETUP.md#5-optional-cc0-reel-soundtracks) for setup.

## Validation and live-service limits

Run frontend checks from the root and backend checks from `backend/` with `npm run typecheck` and `npm test`. The API needs PostgreSQL; genuine online AI additionally needs a valid server-side Groq key. Without these services, local offline country browsing and the labelled local TerraMind fallback remain available. No live Groq response is claimed unless a successful authenticated request has been exercised.
