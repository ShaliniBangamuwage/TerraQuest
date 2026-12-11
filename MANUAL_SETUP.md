# TerraQuest Manual Setup

This is the list of setup actions that cannot be completed in the repository. Never put server credentials in a root `.env` variable prefixed with `EXPO_PUBLIC_`, commit either `.env` file, or paste credential values into chat.

## 0. Rotate previously exposed credentials

The following variable names were identified in prior repository history as requiring rotation. Rotate the underlying credentials before using a deployment; do not paste or commit the new values:

- `DATABASE_URL`: rotate the database password in the database provider console (for Neon, use [Neon Console](https://console.neon.tech/)); update the connection URL in `backend\.env`.
- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`: generate two independent replacements with `openssl rand -base64 48`, update both in `backend\.env`, and restart the API. Existing sessions will be invalidated.
- `GROQ_API_KEY`: revoke and replace it in [Groq Console API Keys](https://console.groq.com/keys).
- `PIXABAY_API_KEY`: replace it from the API-key controls at [Pixabay API](https://pixabay.com/api/docs/).
- `REST_COUNTRIES_API_KEY`: revoke and replace it from the account/dashboard that issued the current API key, then update `backend\.env`.

## 1. Configure the API and Expo Go

**Required to run the application with the backend. Free with local PostgreSQL; an external database may have its own plan limits.**

1. Install Node.js 22.11 or newer, npm 10 or newer, Docker Desktop, and Expo Go on the Android phone.
2. In PowerShell, from the repository root:

   ```powershell
   Copy-Item .env.example .env
   Copy-Item backend\.env.example backend\.env
   notepad .env
   notepad backend\.env
   ```

3. Set `DATABASE_URL`, two different random `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` values, `WEB_ORIGINS`, and `REST_COUNTRIES_API_KEY` in `backend\.env`. The example starts local PostgreSQL. Set a local-only `POSTGRES_PASSWORD` in the same PowerShell session before `docker compose up -d postgres` in `backend\`, and use the matching URL-encoded password in `DATABASE_URL`. Do not reuse production credentials for local development.
4. From `backend\`, run:

   ```powershell
   npm ci
   npm run prisma:generate
   npm run db:migrate:dev
   npm run start:dev
   ```

5. In a second terminal at the repository root, set the API URL to the computer's Wi-Fi/LAN IPv4 address (not `localhost`) and start Expo Go:

   ```powershell
   $env:EXPO_PUBLIC_API_URL = 'http://<COMPUTER-LAN-IP>:3000/api'
   npm ci
   npm start -- --go --lan
   ```

   Find the Wi-Fi IPv4 address with `ipconfig`. The phone and computer must be on the same network. If LAN discovery is blocked, use `npm start -- --go --tunnel`.

**Verify:** `http://localhost:3000/api/health` returns the API health response on the computer; scan the Expo QR code in Expo Go and confirm the app opens. Physical-device GPS and permission behavior still needs to be checked on the actual phone.

## 2. Google Maps: Places API (New) and Routes API

**Optional for live Radar. A free Maps Demo Key is available for testing; standard production keys use usage-based Maps Platform pricing.**

1. Sign in with a personal Google Account and open [Get a Maps Demo Key](https://console.cloud.google.com/google/maps-hosted/tos?ref=https://developers.google.com/maps/). Accept the Maps Demo Project Terms and copy the key shown by Google. Demo keys are for prototyping, support 100 requests per day for each supported API, and stop at the limit without billing; they are not production credentials.
2. In `backend\.env`, set both `GOOGLE_PLACES_API_KEY` and `GOOGLE_ROUTES_API_KEY` to that demo key. The server calls:
   - **Places API (New)** — `places.googleapis.com`, Nearby Search `places:searchNearby`.
   - **Routes API** — `routes.googleapis.com`, `computeRoutes`.
3. To use standard production keys instead, open [Google Cloud Console](https://console.cloud.google.com/), select a project, choose **APIs & Services → Library**, enable **Places API (New)** and **Routes API**, then create separate API keys under **APIs & Services → Credentials**. Attach a billing account, restrict each key to its corresponding API and to the backend's fixed egress IP where available, configure quotas and budget alerts, and put the keys only in the two backend variables above.

**Verify:** open Live Radar while online and grant foreground location permission; places appear only when real provider calls succeed. Routes show an estimate only after a successful Routes API response. Google Maps navigation links do not require a Google key. Maps Demo Key availability and pricing/quotas can change; check [current pricing](https://developers.google.com/maps/billing-and-pricing/pricing) before moving to a billable key.

Google place bookmarks persist only the exempt Place ID. Place names, addresses, ratings, coordinates, and route results are not cached by TerraQuest. Live Google Places results display Google Maps attribution. See [Places API policies](https://developers.google.com/maps/documentation/places/web-service/policies).

## 3. Google Cloud Translation

**Optional and usage-metered. The current pricing page lists a monthly $10 credit covering the first 500,000 translated characters, then $20 per million characters for the basic text service. Billing setup is required; check current pricing and set budget alerts.**

1. In the same or another Google Cloud project, open **APIs & Services → Library**, enable **Cloud Translation API** (`translate.googleapis.com`), and ensure billing is enabled.
2. Under **APIs & Services → Credentials → Create credentials → API key**, create a server key. Restrict it to **Cloud Translation API** and the backend's fixed server egress IP.
3. Set `GOOGLE_TRANSLATE_API_KEY` in `backend\.env`. Do not put it in the Expo environment.

**Verify:** translate text in the Language Assistant while signed in. If the key is absent or the service fails, TerraQuest reports the provider error and still offers the English offline phrase set. See [Cloud Translation pricing](https://cloud.google.com/translate/pricing).

## 4. Google sign-in, Calendar, Drive, and optional Gmail

**Optional. Google sign-in and service linking use the same backend-managed authorization-code callback. Gmail is optional and requires additional OAuth review/consent.**

1. In [Google Cloud Console](https://console.cloud.google.com/), select the project that owns the OAuth client.
2. Open **APIs & Services → Library** and enable only the APIs used:
   - **Google Calendar API** (`calendar-json.googleapis.com`) for reading events and explicitly creating selected trip events
   - **Google Drive API** (`drive.googleapis.com`)
   - **Gmail API** (`gmail.googleapis.com`) only if you choose the optional booking preview/import
3. Open **Google Auth Platform → Branding** and configure the app name, support email, and developer contact. Under **Audience**, choose **External** for personal Google accounts and add your account under **Test users** while the app is in testing. Publishing/verification may be required for production or sensitive scopes.
4. Open **Google Auth Platform → Clients → Create client → Web application**. Add the exact backend callback URL to **Authorized redirect URIs**:

   ```text
   http://localhost:3000/api/google/oauth/callback
   ```

   This loopback URI is for local testing only. For a real deployment, register the public HTTPS backend callback instead:

   ```text
   https://<PUBLIC-API-HOST>/api/google/oauth/callback
   ```

   Set `GOOGLE_OAUTH_REDIRECT_URI` to the same complete URI. This one exact API callback is used by linking and sign-in; it must match Google's client exactly. No client-supplied callback URL, redirect, or OAuth state is accepted.
5. Copy the Web client ID and secret into `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`. The backend handles the authorization code, state, PKCE verifier, OIDC nonce, token exchange and identity validation. Expo Go/native sign-in returns TerraQuest's normal access/refresh-token response through a short-lived single-use completion handle; web sign-in sets the existing HttpOnly session cookies and redirects only to `GOOGLE_AUTH_WEB_ORIGIN`.
6. For Expo Web sign-in, set `GOOGLE_AUTH_WEB_ORIGIN` to the exact origin of the TerraQuest web app, without a path, query, or trailing slash (for example `https://app.example.test`). For local web testing, use the local app origin such as `http://localhost:8081`. The backend never accepts a return origin from a request. Native sign-in does not use this variable.
7. Generate the backend token-encryption key without printing or committing it. For example, in a shell with OpenSSL:

   ```powershell
   openssl rand -hex 32
   ```

   Store the resulting 64-character hex string in `GOOGLE_TOKEN_ENCRYPTION_KEY` in `backend\.env`. Keep a secure backup; losing it makes stored OAuth tokens unreadable. Restart the backend after editing environment variables.
8. Keep authorization incremental. The backend uses one **Web application** OAuth client and requests only the scopes needed for the selected operation:
   - Sign-in identity: `openid email`; the backend validates Google ID-token audience, issuer, expiry, email verification, and the server-generated OIDC nonce.
   - Account identity for authenticated Google service linking: `openid email`
   - Calendar event read/write: `https://www.googleapis.com/auth/calendar.events`. Calendar read is limited by the app to the primary calendar, upcoming 90 days and 50 events; event creation happens only after the user selects a trip and confirms a validated event form. Writes use a server-enforced idempotency key. This is not two-way synchronization.
   - Private Drive app data: `https://www.googleapis.com/auth/drive.appdata`
   - Optional Gmail read-only preview/import: `https://www.googleapis.com/auth/gmail.readonly`

The OAuth environment names are `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `GOOGLE_AUTH_WEB_ORIGIN` (web sign-in only), and `GOOGLE_TOKEN_ENCRYPTION_KEY`. `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_ANDROID_CLIENT_ID`, and `GOOGLE_IOS_CLIENT_ID` are not used. Google sign-in never associates an existing TerraQuest account by matching email: if the email already belongs to an unlinked account, sign in with that account and explicitly link Google from integrations.

**Verify:** sign in with Google using a browser to exercise the server callback; native token delivery and web cookies follow the existing session conventions. The **Profile → Google integrations** screen can explicitly connect/unlink each service. Calendar event creation requires a selected trip, title, timezone-bearing timestamps and an idempotency key; read remains limited to upcoming events and no two-way sync is claimed. Drive backup/restore remains user-confirmed; restore requires the backup file ID and adds copies. Gmail preview requires consent; importing additionally requires selecting one message and one trip and affirming a second consent. The saved booking record contains only the reviewed message headers/snippet and trip association; TerraQuest does not parse or infer booking facts. Gmail metadata records are private and can be reviewed in the integrations screen. Do not enable Gmail unless you want to grant read-only mailbox access. Calendar `.ics` and external flight/hotel links do not require Google OAuth.

The migration `backend\prisma\migrations\20261211_google_auth_calendar_bookings` adds the Google identity map, short-lived native sign-in completion records, idempotent Calendar writes and user-reviewed Gmail booking metadata. Apply it with `npm --prefix backend run db:migrate` before using these features.

## 5. Optional CC0 reel soundtracks

**Optional and free; no billing account, OAuth, or redirect URI is required.** TerraReels searches Freesound and filters results to Creative Commons Zero (CC0) only. The API key stays on the backend. Audio previews are streamed, not downloaded or cached, and are unavailable offline. Expo Audio is included in Expo Go; the app disables microphone and background-audio permissions.

1. Create/sign in to a Freesound account and open [Freesound API credentials](https://freesound.org/apiv2/apply).
2. Request a token-based API credential for this application. Use the **Client secret/API key** value; do not create an OAuth client.
3. Add that value as `FREESOUND_API_KEY` in `backend\.env`. Never put it in `.env`, an `EXPO_PUBLIC_` variable, source code, or a request from the Expo client.
4. Restart the backend. Verify the provider-backed route without placing the key in the command:

   ```powershell
   Invoke-RestMethod -Uri 'http://localhost:3000/api/media/soundtracks?query=travel%20ambient'
   ```

   A successful response is an array containing only validated CC0 results with HTTPS Freesound preview/source links. An empty array means the provider returned no matching CC0 items; a service error means the key or provider is unavailable.
5. In TerraReels, choose the music-note action on a reel and select **Use this sound**. Confirm that the CC0 attribution label is shown and that audio plays on a device with media volume enabled. Browser/device audio output has not been certified by a backend response alone.

Freesound's token endpoint requires a Freesound account and API key but not a paid plan. There are no Google scopes or redirect URLs. TerraQuest does not persist audio files; offline audio playback is not supported.

## 6. Licensed offline maps

**Blocked pending a tile-provider license/plan and user choice. No Google Maps tiles are downloaded, and TerraQuest does not currently ship a MapLibre offline-tile implementation.**

Choose a provider whose written terms permit offline tile downloads and storage, review its attribution, region/download limits, expiry, and commercial-use terms, and provide its tile endpoint/style/credentials only after selecting that provider. MapLibre Native requires a custom Expo development build and will not run in Expo Go. Do not use Google's map tiles or public OpenStreetMap tile servers as an offline-download source. Provider selection and terms must be confirmed before this integration can be completed safely.

## 7. Free services that need no credentials

- **Frankfurter reference currency rates:** no key or billing account; rates are central-bank reference observations, not real-time trading rates. TerraQuest caches successful dated results per account for offline use. See [Frankfurter](https://frankfurter.dev/).
- **Open-Meteo weather:** no API key for the current weather lookup. Results are not represented as current while offline.
- **Google Maps deep links, Google Flights/Hotels links, and Calendar template/ICS export:** no API credentials; these open an external app or website.

## 8. Final local verification commands

Run after configuration, from the repository root:

```powershell
npm run typecheck
npm run lint
npm test -- --runInBand
npx expo-doctor
npx expo export --platform android
```

From `backend\`:

```powershell
npm run typecheck
npm test
npm run build
npm run prisma:generate
npx prisma migrate status
```

Database migration commands contact the configured database. Do not run them against a production or Neon database unless you intend to apply the checked-in migrations and have confirmed the target.

## 10. Runtime credential status

The following provider credentials remain required for their live features:

- `FREESOUND_API_KEY`: required only for licensed CC0 soundtrack discovery. The original Pixabay reel video audio remains available without this key.
- `GOOGLE_OAUTH_CLIENT_ID`: required for Google Sign-In and service linking.
- `GOOGLE_OAUTH_CLIENT_SECRET`: required with the OAuth client ID.
- `GOOGLE_OAUTH_REDIRECT_URI`: use `http://localhost:3000/api/google/oauth/callback` locally.
- `GOOGLE_AUTH_WEB_ORIGIN`: use the exact Expo Web origin, for example `http://localhost:8081`.
- `GOOGLE_TOKEN_ENCRYPTION_KEY`: generate with `openssl rand -hex 32`.
- `GOOGLE_TRANSLATE_API_KEY`: required for live text translation.
- `GOOGLE_PLACES_API_KEY`: required for Live Radar provider results.
- `GOOGLE_ROUTES_API_KEY`: required for walking and driving route estimates.

Until these values are configured, TerraQuest must report the provider as unavailable rather than claim success.

## 9. Final physical-device and account verification checklist

Complete these checks after the credentials above are configured. All items marked required are unavailable until your account, provider credentials or physical Android device are available.

- [ ] **Database and migrations (required)**
  - Start the backend and confirm `http://localhost:3000/api/health` returns HTTP 200.
  - Apply the checked-in migrations with `npm --prefix backend run db:migrate`.
  - Confirm `npx --prefix backend prisma migrate status` reports the migrations as applied.
- [ ] **Expo Go on Android (required)**
  - Set `EXPO_PUBLIC_API_URL=http://<COMPUTER-LAN-IP>:3000/api`.
  - Run `npm start -- --go --lan`.
  - Scan the QR code from the Expo Go app while the phone and computer use the same network.
  - Verify login, country discovery, favourites and navigation open correctly.
- [ ] **Foreground GPS (required physical check)**
  - Open Live Radar on the phone.
  - Approve foreground location permission.
  - Confirm latitude, longitude, accuracy, timestamp and country/city are shown.
  - Deny permission once and confirm TerraQuest shows the denial state without crashing.
  - Disable location services and confirm the unavailable-location state is shown.
- [ ] **Google Places and Routes (optional, usage-metered)**
  - Configure `GOOGLE_PLACES_API_KEY` and `GOOGLE_ROUTES_API_KEY`.
  - Enable Places API (New) and Routes API.
  - Open Live Radar and verify real nearby results for the phone's actual position.
  - Select walking and driving routes and verify real distances/durations or a provider error state.
- [ ] **Cloud Translation (optional, usage-metered)**
  - Enable Cloud Translation API and set `GOOGLE_TRANSLATE_API_KEY`.
  - Translate text using source-language auto-detection and a selected target language.
  - Verify an actual translated result; do not treat the offline phrase list as a translation-provider success.
- [ ] **Google OAuth and account linking (optional)**
  - Configure the Web OAuth client and exact callback in Google Auth Platform.
  - Set `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `GOOGLE_AUTH_WEB_ORIGIN` and `GOOGLE_TOKEN_ENCRYPTION_KEY`.
  - Sign in normally with TerraQuest, then explicitly connect Google Calendar, Drive and optional Gmail.
  - Verify status, unlink and token-revocation behavior.
- [ ] **Google Calendar (optional)**
  - Enable Calendar API and grant `calendar.events`.
  - Create a selected trip event and verify it appears in the primary Google Calendar.
  - Confirm the app displays the event as a one-time idempotent write, not as two-way synchronization.
- [ ] **Google Drive backup (optional)**
  - Enable Drive API and grant `drive.appdata`.
  - Create a user-confirmed backup and verify the app data file exists in Google Drive app data.
  - Restore the backup and verify only the intended account records are restored.
- [ ] **Gmail booking import (optional, sensitive scope)**
  - Enable Gmail API and grant `gmail.readonly` only if mailbox review is wanted.
  - Complete consent, preview a selected booking message and confirm the trip association/import.
  - Verify no message content is claimed as a parsed booking fact without user review.
- [ ] **CC0 reel audio (optional, free)**
  - Set `FREESOUND_API_KEY`.
  - Open a reel, choose a CC0 soundtrack and confirm actual audible playback on the phone.
  - Confirm streamed audio stops or pauses correctly and that no audio is claimed offline.
- [ ] **TerraReels and weak-network behavior (physical check)**
  - Verify smooth vertical swiping and duplicate-free feed progression.
  - Switch to cellular/weak network and confirm lower-quality fallback or a clear loading/recovery state.
  - Verify reel interactions and recommendations for an authenticated account.
- [ ] **Offline travel tools (physical check)**
  - Create and edit a trip, expense, journal entry and emergency contact while offline.
  - Force-close and reopen Expo Go; verify local records remain.
  - Reconnect and verify pending mutations synchronize once without duplicates.
- [ ] **Licensed offline map provider (blocked until you choose a provider)**
  - Select a tile provider that explicitly permits offline downloads and provide written attribution/terms.
  - Configure the licensed style URL and credentials.
  - Build a native development build if MapLibre is required; Expo Go will not support a custom native MapLibre module.
- [ ] **Account privacy (required)**
  - Export personal travel data and confirm the exported records belong to the signed-in account.
  - Delete test account data and confirm server and user-specific local records are removed or explicitly queued for removal.
