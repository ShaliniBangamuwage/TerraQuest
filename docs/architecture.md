# TerraQuest Architecture

## Platform and boundaries
TerraQuest is an Expo SDK 58 / React Native 0.88.2 TypeScript application organized by feature and service boundary. Expo Go is the default development target. The Android project and local Android NDK configuration are retained for future development builds; no iOS project is checked in. Expo Go does not use the Android project to compile the app.

- `src/app`: Redux store, typed hooks, providers, and app initialization
- `src/navigation`: typed root stack and tab navigators
- `src/features`: authentication, discovery, countries, favourites, collections, profile, and TerraMind flows
- `src/services`: REST/AI clients, Expo SQLite, SecureStore, networking, and repositories
- `backend`: NestJS API, Prisma schema/migrations, JWT sessions, profile/data APIs, and Groq tooling
- `src/shared`: reusable components, hooks, utilities, types, constants, and errors
- `src/theme`: Neo-Expedition semantic tokens and theme provider

## State and persistence
- Redux Toolkit owns application coordination, preferences, authentication, catalogue state and asynchronous request lifecycle.
- Redux never persists authentication credentials.
- Native platforms use Expo SQLite for country records and offline favourite snapshots; web uses IndexedDB with matching `countries` and `favourites` object stores.
- Expo SecureStore stores authentication credentials outside Redux and the database.
- AsyncStorage stores account-scoped theme preferences, local AI history, last-known foreground location, user-entered emergency contacts, diary entries, translation history, and cached currency snapshots. Emergency contacts and diary entries stay usable offline and synchronize through the authenticated travel API with a persistent idempotent retry queue; foreground GPS remains device-local and is not included in journal sync. Credentials are not stored in AsyncStorage.
- Expo Network is the connectivity adapter.

The native SQLite database is initialized through `SQLiteProvider` and versioned with `PRAGMA user_version`. Web initializes IndexedDB stores before rendering the app. Each platform has an isolated provider entry so the web bundle does not import Expo SQLite. Initialization failures are surfaced in the UI with a retry action. Schema changes must be introduced as migrations. SecureStore failures and invalid stored credential data are surfaced to the caller rather than silently ignored.

## Offline lifecycle
Load local SQLite state first, determine connectivity, then refresh from REST Countries when possible. Validate and persist successful responses atomically, and preserve cached state when refresh fails. Store sufficient country snapshots with favourites so they remain usable after restart and cache refreshes.

## Navigation and presentation
The typed root stack separates authentication from the authenticated application. Its four tabs are Explore, TerraReels, Atlas, and Profile; country exploration, comparison, and details are stack routes. Favourites are reachable from the shared top-right header action, and TerraMind is available as a floating assistant with country/reel context. The Neo-Expedition palette, spacing, shape, and typography tokens are centralized in `src/theme/tokens.ts`. Bundled display fonts are intentionally not claimed until licensed font files are added.

The theme preference supports system, light, and dark appearance and is persisted locally and to the authenticated account when the API is available.

## TerraMind AI
The NestJS API authenticates chat requests and keeps Groq credentials server-side. Tool calls use server-validated REST Countries, weather, currency, time, favourites, and itinerary sources. The Expo client stores device-local conversation history and falls back to clearly labelled deterministic answers from cached country data when unauthenticated or offline. Online conversation persistence and real Groq responses require configured PostgreSQL and a valid `GROQ_API_KEY`.

## Expo Go capability boundary
Expo SQLite, Expo SecureStore, Expo Network, and the navigation stack used here are supported for Expo Go. SecureStore's biometric `requireAuthentication` behavior is limited in Expo Go. A feature that adds a native module not bundled in Expo Go, or needs a custom config plugin, requires an Expo development build; keep the retained native project files available for that path.

## TerraReels media path
- The personalized feed is served by NestJS and falls back to live Pixabay search when the personalized service is unavailable. The client deduplicates by provider ID and video URL across refreshes/pages, keeps one paused next-item player for preloading, and pauses players when the screen or app is inactive.
- Pixabay video files are streamed from the provider and are not cached for offline playback. Playback status drives loading/error UI and an explicit skip/retry path.
- Optional soundtracks use a separate NestJS Freesound adapter. `FREESOUND_API_KEY` remains server-side; the adapter accepts only provider-marked CC0 results with HTTPS Freesound preview/source URLs, rate-limits provider calls, and caches metadata only. Expo Audio streams the selected preview and releases the player when the reel changes.
- Expo Audio is available in Expo Go. Its config plugin disables microphone access, background recording, and background playback because TerraQuest only needs foreground sound playback.

## TerraQuest 4.0 travel services
- Live Radar requests foreground location permission only, uses Expo Location, reverse geocodes through the device provider, and queries Google Places/Routes through authenticated server adapters. Provider results are shown in-memory with Google Maps attribution; only exempt Google Place IDs are persisted, never names, addresses, ratings, route estimates, or Google coordinates.
- Trips, expenses, saved places and destination packs use account-scoped local persistence with a mutation queue. Reconnect attempts synchronize queued trip/expense mutations with exponential backoff and duplicate prevention by mutation ID.
- Currency reference snapshots are fetched from Frankfurter's no-key reference API, cached locally by account/base currency, and labelled with the provider's effective date; offline totals are not converted without a matching cached rate.
- Google Places, Routes and Translation credentials remain backend-only. Missing provider configuration produces unavailable-service errors instead of fabricated results. On startup, legacy cached Google place details are removed; Place IDs remain available for online refresh.
- The travel wallet performs local expense calculations and CSV export. Currency conversion is an optional central-bank reference-rate lookup with an offline cache, not a real-time quote. Translation history uses device storage and Google Cloud Translation when configured; downloaded packs contain English source phrases and never invent missing translations.
- Travel Guardian keeps user-entered emergency contacts locally first and synchronizes them to the authenticated account when connected; journal entries follow the same sync behavior. Both support remote ID reconciliation and queued create/update/delete operations. Travel Guardian uses official external advisory links and never claims to auto-call emergency services.
- Profile links to a Google integrations screen for independent consent, connection status, unlink, read-only Calendar events, user-confirmed Drive backup/restore, and an optional Gmail message preview. The backend uses one fixed Web OAuth callback, one-time server-side state, PKCE, AES-256-GCM token storage, refresh, and revocation. These account-linking features require external OAuth configuration and a reachable database; Google Sign-In is not implemented.
- Calendar OAuth is read-only and the Gmail preview is not a booking import. Camera OCR and licensed offline map tiles are not implemented; MapLibre/native mapping needs an explicitly licensed provider and a development build.
