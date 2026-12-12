# TerraQuest Manual Setup

No Google Cloud account, OAuth credentials, billing account, or payment card is required.

## Requirements

- Node.js 22.11 or newer and npm 10 or newer.
- Docker Desktop for the local PostgreSQL backend.
- Expo Go on the Android phone.
- Computer and phone connected to the same Wi-Fi for LAN mode.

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
EXPO_PUBLIC_API_URL=http://<COMPUTER-LAN-IP>:3000/api
EXPO_PUBLIC_AUTH_PROVIDER=backend
```

In a second terminal at the repository root:

```powershell
npm ci
npm start -- --go --lan
```

Scan the terminal QR code using Expo Go. If LAN discovery is blocked, use `npm start -- --go --tunnel`. Restart Expo after changing `.env`.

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

Set optional keys only in `backend\.env`, never in a client `EXPO_PUBLIC_*` variable. No Google APIs are used. Google Maps may be opened as an external navigation link without an API key.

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
