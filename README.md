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

For local web, `EXPO_PUBLIC_API_URL` defaults to `http://localhost:3000/api`. For native Expo Go, set `EXPO_PUBLIC_NATIVE_API_URL` to `http://<computer-LAN-IP>:3000/api` before starting Expo, then scan its QR code on the same network. Never point a physical device at `localhost`. Use `npm start -- --tunnel` if the device cannot reach the development machine over LAN.

### Authentication options

The default `EXPO_PUBLIC_AUTH_PROVIDER=backend` preserves TerraQuest's existing PostgreSQL-backed accounts and refresh-token sessions. For the assignment's public DummyJSON authentication demonstration, set `EXPO_PUBLIC_AUTH_PROVIDER=dummyjson` in the root `.env` and restart Expo. DummyJSON mode uses its own SecureStore token namespace and does not send an existing TerraQuest backend session to API routes.

DummyJSON's `POST /users/add` endpoint is simulated: it returns a user-shaped response but does not create an account that can later sign in. Use one of DummyJSON's published demo accounts to demonstrate login. Backend-only features still require the regular backend provider and a configured backend; DummyJSON credentials are not TerraQuest backend credentials.

Google sign-in is optional and appears disabled until an allowed Google Web client ID is configured in both the Expo app and backend. Web uses Google OpenID Connect; Android uses the native Google Sign-In SDK in a development build. Expo Go does not include that native SDK, so Google sign-in is unavailable there. Google identity tokens are verified by the backend before account creation/session issuance. A Google identity is not silently linked to an existing password account; account collisions are rejected. Only the name, verified email and profile photo are requested. See [MANUAL_SETUP.md](./MANUAL_SETUP.md#optional-google-sign-in) for setup.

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

Set `.env` to `EXPO_PUBLIC_NATIVE_API_URL=http://<computer-LAN-IP>:3000/api`, then restart Expo. Keep `EXPO_PUBLIC_API_URL=http://localhost:3000/api` for same-site web cookies. Keep the phone and computer on the same Wi-Fi network, open Expo Go, and scan the QR code shown in the terminal.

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
See [MANUAL_SETUP.md](./MANUAL_SETUP.md) for local database, optional provider, device, and optional Google OAuth setup steps. Google authentication requires OAuth credentials but no billing account or payment card.

### Project structure and important files

```text
src/app/                 Redux store, preferences, typed hooks
src/features/            Auth, discovery, favourites, travel, reels, tools, profile
src/navigation/          Typed authentication/app stacks and five-tab navigation
src/services/api/        Backend, DummyJSON, country and free-provider clients
src/services/storage/    Secure session storage and platform persistence
src/shared/               Reusable components, hooks, utilities, and types
src/theme/                Theme provider, tokens, responsive layout helpers
backend/src/              NestJS API modules, controllers, and services
backend/prisma/           Prisma schema and checked-in migrations
docs/screenshots/         Current genuine Explore, Atlas, and Japan-details captures
```

### Main API routes

The backend base URL is `EXPO_PUBLIC_API_URL` for web and `EXPO_PUBLIC_NATIVE_API_URL` for native clients (both default to `http://localhost:3000/api`).

| Route | Purpose |
|---|---|
| `GET /api/health` | Backend health check |
| `POST /api/auth/register`, `/login`, `/refresh`, `/logout`; `GET /api/auth/me` | TerraQuest backend authentication and session |
| `GET /api/countries`, `/api/countries/:code` | Country catalogue and details |
| `GET /api/users/me/favourites`, `POST /api/users/me/favourites` | Authenticated saved destinations |
| `GET /api/providers/nearby`, `/route`; `POST /api/providers/translate` | Nearby places, routing, and online translation adapters |
| `POST /api/ai/chat` | Authenticated TerraMind request |

Swagger documents the full current API at `http://localhost:3000/api/docs`. DummyJSON authentication uses `https://dummyjson.com/auth/login` and simulated `POST /users/add`; it does not replace the TerraQuest API or issue tokens that the backend accepts.

### Key architecture decisions

1. Keep the existing backend authentication as the default; make DummyJSON opt-in so existing TerraQuest users and data are preserved.
2. Keep provider tokens separate and store native credentials in SecureStore; never send a DummyJSON token as a TerraQuest API credential.
3. Use local SQLite/IndexedDB snapshots for country and favourite access, then refresh/synchronize when connectivity returns.
4. Report unavailable providers honestly; use only cached/local records for offline behavior instead of claiming a live service worked.

## Implemented experience

- REST Countries discovery, search, region filters, country details, related-country navigation and comparison
- Persistent native SQLite/web IndexedDB country cache, favourites and collections
- Offline banners, cache hydration, reconnect refresh, retry states and account-scoped local data
- PostgreSQL-backed NestJS registration, login, refresh sessions, logout, profile, password change and account deletion
- Argon2id password hashing; native SecureStore tokens and web HttpOnly cookies
- Persistent account preferences and Atlas Glass light/dark/system themes
- Bundled Natural Earth Atlas background with translucent, responsive glass surfaces and floating mobile navigation
- Online TerraMind conversation history and Groq tool-calling when configured; clearly labelled local fallback otherwise
- Five-tab Explore / TerraReels / Atlas / Favourites / Profile navigation with a persistent floating TerraMind assistant and country/reel context
- Pixabay-backed, attributed destination photography and portrait travel videos; server-side 24-hour search caching and hosted image assets
- TerraReels preloads one upcoming video, deduplicates items across feed refreshes/pages, shows playback recovery states, and can stream optional Freesound CC0 sound previews when `FREESOUND_API_KEY` is configured
- Foreground Live Radar with Expo Location, reverse geocoding, OpenStreetMap/Overpass nearby places, OSRM routing and external navigation links
- Offline trip planning, destination packs, reconnect mutation queues and an offline travel wallet with CSV export and cached daily currency reference rates
- Travel translator with the free MyMemory API, text-to-speech and offline essential phrases
- Travel Guardian and a digital passport based on actual trips, favourites and offline diary entries

## Screenshots

| Explore | Atlas |
|---|---|
| ![TerraQuest Explore screen](./docs/screenshots/explore.png) | ![TerraQuest Atlas screen](./docs/screenshots/atlas.png) |

![Japan country details](./docs/screenshots/japan-details.png)

The repository currently has these three real captures. Capture Welcome, Login, Registration, Favourites, and offline-mode screenshots on the target device before submitting; no placeholder or generated screenshot is presented as device evidence.
Welcome-screen photography sources and license details are listed in [image-attributions.md](./docs/image-attributions.md).

## Expo Go and native capabilities

Expo SQLite and SecureStore are included in Expo Go. Standard secure key-value storage is supported; SecureStore's biometric `requireAuthentication` flow has Expo Go limitations and would need to be validated in a development build. No Android/Gradle build is required for the current workflow.

## Backend configuration

Copy `backend/.env.example` to `backend/.env`. Configure `DATABASE_URL`, two distinct random JWT secrets of at least 32 characters, and `WEB_ORIGINS`. `REST_COUNTRIES_API_KEY` is optional but provides the complete catalogue; the no-key provider response may contain only a sample. Optionally set `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_TIMEOUT_MS`, and `PIXABAY_API_KEY`. `PIXABAY_CACHE_DIR` can override the default ignored `backend/.cache/pixabay` media cache. Keep this file local; it is ignored by Git. Do not use `EXPO_PUBLIC_*` for secrets.

The Compose file starts a local PostgreSQL 16 instance. Before running it, set a local-only `POSTGRES_PASSWORD` in the shell and use matching credentials in `DATABASE_URL`. Then run `npm run prisma:generate` and `npm run db:migrate:dev` from `backend/`. For a deployed environment, use `npm run db:migrate` to apply checked-in migrations.

The frontend API base defaults to `http://localhost:3000/api`; set `EXPO_PUBLIC_API_URL` for web and `EXPO_PUBLIC_NATIVE_API_URL` for native clients when using a different host. Web uses credentials-enabled CORS and cookies; add the exact Expo Web origin to `WEB_ORIGINS`. Expo Go on a physical device requires the development computer's LAN address instead of `localhost`.

### Free travel provider integrations

Google Cloud is only used when optional Google authentication is configured; no Google mapping or travel-data APIs are used.

- Live nearby places use Overpass against OpenStreetMap data and enforce local request limits.
- Routes use public OSRM routing. Address origins and destinations use Nominatim lookup.
- Live navigation links open external maps without provider API keys.
- Translation uses the free MyMemory API when available. Offline essential phrases remain usable without internet.
- Calendar export uses downloadable `.ics` files.
- Backup and restore use TerraQuest local JSON exports.

Provider limits, network outages and attribution requirements are handled with cached data and clear unavailable states.

### Licensed offline maps

No Google Maps or Google-provided map tiles are cached. For a native development build, use **MapLibre Native** only with a provider whose terms permit offline tile storage, for example an explicitly licensed commercial tile provider or a suitable map service. Add provider attribution, tile caching limits and expiry. MapLibre is not part of Expo Go and requires `npx expo prebuild` and a development build. The current country/atlas experience remains functional without native map tiles.

Camera OCR requires a native development build and an OCR SDK; it is not claimed as available in Expo Go. Google Calendar, Google Drive, Gmail import and Google Maps APIs are not used. See [MANUAL_SETUP.md](./MANUAL_SETUP.md) for optional Google sign-in setup.

Expo Web and native builds load the country catalogue through `GET /api/countries` and profiles through `GET /api/countries/:code`. The backend adapts REST Countries v5 responses to TerraQuest's country model, keeping its API key server-side. Both platforms use the existing country cache for offline access. The public REST Countries demo key returns only a sample record; a personal key is required for the complete catalogue.

Pixabay media is fetched only by the backend. `GET /api/media/photos?query=...` returns attributed metadata and local asset URLs; the first asset request downloads the image to the backend cache before serving it. Search results and image responses are cached for 24 hours. `GET /api/media/reels` returns portrait videos that play from Pixabay's permitted video URLs, with thumbnails hosted by the backend. The UI displays creator and Pixabay attribution. No Pixabay key is sent to Expo clients.

Optional TerraReels soundtracks use `GET /api/media/soundtracks?query=...`, backed by Freesound's token API. The backend accepts only Creative Commons Zero (CC0) results and keeps `FREESOUND_API_KEY` server-side. Preview audio streams from Freesound and is not cached or available offline. See [MANUAL_SETUP.md](./MANUAL_SETUP.md#5-optional-cc0-reel-soundtracks) for setup.

## Validation and live-service limits

Run `npm run typecheck`, `npm run lint`, and `npm test -- --runInBand` from the root. Backend tests and build require dependencies in `backend/`; PostgreSQL-backed runtime behavior requires a configured database. Genuine online AI additionally requires a valid server-side Groq key. Without these services, local cached/offline country browsing and the labelled local TerraMind fallback remain available. No live Groq response or physical-device behavior is claimed unless personally exercised.
