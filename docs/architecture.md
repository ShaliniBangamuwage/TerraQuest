# TerraQuest Architecture

## Platform and boundaries
TerraQuest is an Expo SDK 58 / React Native 0.88.1 TypeScript application organized by feature and service boundary. Expo Go is the default development target. The existing native Android and iOS folders and the local Android NDK configuration are retained for future development builds; Expo Go does not use them to compile the app.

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
- AsyncStorage stores non-sensitive account-scoped theme preferences and local AI conversation history.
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

## TerraQuest 4.0 travel services
- Live Radar requests foreground location permission only, uses Expo Location, reverse geocodes through the device provider, and queries Google Places/Routes through authenticated server adapters.
- Trips, expenses, saved places and destination packs use account-scoped local persistence with a mutation queue. Reconnect attempts synchronize queued trip/expense mutations with exponential backoff and duplicate prevention by mutation ID.
- Google Places, Routes and Translation credentials remain backend-only. Missing provider configuration produces unavailable-service errors instead of fabricated results.
- The travel wallet performs local expense calculations and CSV export. Translation history uses device storage and Google Cloud Translation when configured; offline essential phrases remain available.
- Travel Guardian stores user-entered emergency contacts locally and uses official external advisory links. It never claims to auto-call emergency services.
- Camera OCR and native Google Sign-In/Drive/Calendar integrations are development-build or OAuth setup boundaries until their providers and credentials are configured.
