# IN3210 Assignment 2 — compliance and evidence

> **Evidence-based draft:** This mapping uses the assignment requirements provided in the conversation. The original course handout was not found in the repository; the student must compare this table with the official rubric. Source-code presence is not proof of physical-device behavior. No mark is guaranteed.

## Status key

- **Implemented:** source and current design support the requirement.
- **Automated:** a named current automated check exercises the behavior.
- **Unverified:** implementation exists but the required live/device behavior has not been personally demonstrated.
- **Missing:** required submission evidence has not yet been created.

## Requirement-by-requirement checklist

### 1. Authentication and session management — 15 marks

| Requirement | Available marks | Status | Direct evidence / verification | Estimated marks |
|---|---:|---|---|---:|
| Registration validates required fields and password confirmation | 1 | Implemented | [authValidation.ts](./src/features/auth/authValidation.ts), [AuthScreens.tsx](./src/features/auth/AuthScreens.tsx) | 0.8–1 |
| Login is connected to a real auth provider and opens the authenticated navigation flow | 1 | Implemented; manual flow unverified | [authProvider.ts](./src/services/api/authProvider.ts), [AppNavigator.tsx](./src/navigation/AppNavigator.tsx) | 0.7–1 |
| Backend sessions restore on launch and handle temporary network failure without discarding the cached user | 2 | Implemented; physical restart unverified | [backendApi.ts](./src/services/api/backendApi.ts), [authSlice.ts](./src/features/auth/authSlice.ts) | 1–1.5 |
| Native credentials use secure storage; web backend auth uses HttpOnly cookies | 2 | Implemented | [secureSessionStorage.ts](./src/services/storage/secureSessionStorage.ts), [backendApi.ts](./src/services/api/backendApi.ts) | 1.5–2 |
| Expired access tokens refresh once, with simultaneous refresh requests deduplicated | 2 | Automated | [backendApi.test.ts](./src/services/api/backendApi.test.ts); full focused suite result to be recorded after final run | 1.5–2 |
| Logout clears the local session and attempts remote invalidation | 1 | Implemented; offline device behavior unverified | [backendApi.ts](./src/services/api/backendApi.ts), [dummyJsonAuth.ts](./src/services/api/dummyJsonAuth.ts) | 0.7–1 |
| DummyJSON login/session behavior is separate from the existing TerraQuest backend account system | 2 | Automated | [dummyJsonAuth.test.ts](./src/services/api/dummyJsonAuth.test.ts), [backendApiProviderIsolation.test.ts](./src/services/api/backendApiProviderIsolation.test.ts) | 1.5–2 |
| DummyJSON registration limitation is disclosed; no persistent account is falsely claimed | 2 | Implemented; live endpoint should be rechecked before demo | [dummyJsonAuth.ts](./src/services/api/dummyJsonAuth.ts), [AuthScreens.tsx](./src/features/auth/AuthScreens.tsx), [MANUAL_SETUP.md](./MANUAL_SETUP.md) | 1–1.5 |
| Cached data remains available through temporary connectivity loss | 2 | Implemented; device-level restoration unverified | [backendApi.ts](./src/services/api/backendApi.ts), [offlineUtils.test.ts](./src/features/countries/offlineUtils.test.ts) | 1–1.5 |

### 2. Navigation and screen flows — 10 marks

| Requirement | Available marks | Status | Direct evidence / verification | Estimated marks |
|---|---:|---|---|---:|
| Typed authentication and application stacks | 2 | Implemented | [types.ts](./src/navigation/types.ts), [AppNavigator.tsx](./src/navigation/AppNavigator.tsx) | 1.7–2 |
| Five primary tabs: Explore, TerraReels, Atlas, Favourites, Profile | 2 | Implemented; device layout still needs manual check | [AppNavigator.tsx](./src/navigation/AppNavigator.tsx) | 1.5–2 |
| Country detail and comparison routes use typed parameters | 2 | Implemented | [types.ts](./src/navigation/types.ts), [AppNavigator.tsx](./src/navigation/AppNavigator.tsx) | 1.7–2 |
| Favourites can be reached from both the tab and existing stack/header route | 1 | Implemented | [FavouritesScreen.tsx](./src/features/favourites/FavouritesScreen.tsx), [AppNavigator.tsx](./src/navigation/AppNavigator.tsx) | 0.8–1 |
| Responsive tab bar, safe-area handling, and keyboard-aware authentication forms | 2 | Source implemented; physical breakpoints and keyboard states unverified | [AppNavigator.tsx](./src/navigation/AppNavigator.tsx), [AuthScreens.tsx](./src/features/auth/AuthScreens.tsx) | 1–1.5 |
| All routes and back-navigation paths personally exercised | 1 | Unverified | Requires manual device walkthrough using [DEMO_GUIDE.md](./DEMO_GUIDE.md) | 0–0.5 |

### 3. API and country data — 15 marks

| Requirement | Available marks | Status | Direct evidence / verification | Estimated marks |
|---|---:|---|---|---:|
| Country catalogue is loaded from REST Countries through the backend adapter | 4 | Implemented; current live runtime not re-probed | [restCountries.ts](./src/services/api/restCountries.ts), backend country service/controller | 2.5–3.5 |
| Country profile details use provider data and typed response mapping | 2 | Implemented; current live runtime not re-probed | [restCountries.ts](./src/services/api/restCountries.ts), country detail flow | 1.3–1.8 |
| Search, region/subregion filtering, and sorting operate on catalogue data | 2 | Implemented | [DiscoveryScreens.tsx](./src/features/discovery/DiscoveryScreens.tsx) | 1.5–2 |
| Catalogue loading, empty, error, and retry states are represented | 2 | Implemented | [DiscoveryScreens.tsx](./src/features/discovery/DiscoveryScreens.tsx), [countriesSlice.ts](./src/features/countries/countriesSlice.ts) | 1.3–1.8 |
| API secrets remain on the server and no-key provider limitations are documented | 2 | Implemented | [backend/.env.example](./backend/.env.example), [README.md](./README.md), [MANUAL_SETUP.md](./MANUAL_SETUP.md) | 1.5–2 |
| Successful live requests and failure/retry behavior are demonstrated in the final app | 3 | Unverified in this task run | Recheck API health and country screens with a configured database/provider | 0.5–2 |

### 4. State management and persistence — 15 marks

| Requirement | Available marks | Status | Direct evidence / verification | Estimated marks |
|---|---:|---|---|---:|
| Redux Toolkit manages app-wide auth, country, and preference state | 2 | Implemented | [store.ts](./src/app/store.ts), feature slices | 1.7–2 |
| Native country and favourite data use SQLite; web uses IndexedDB | 3 | Implemented; device persistence unverified | [services/storage/](./src/services/storage/) | 2–2.7 |
| Favourites are locally available, account-scoped, and retain offline snapshots | 4 | Implemented; cross-account device test pending | [favouritesSlice.ts](./src/features/favourites/favouritesSlice.ts), favourites repository | 2.7–3.5 |
| Collections and queued mutations preserve local user changes | 2 | Implemented; backend synchronization depends on configured database | collections and sync services | 1.2–1.8 |
| Preferences and non-sensitive local state persist without putting tokens in AsyncStorage | 2 | Implemented | [ProfileScreen.tsx](./src/features/profile/ProfileScreen.tsx), [secureSessionStorage.ts](./src/services/storage/secureSessionStorage.ts) | 1.5–2 |
| Reconnection synchronization avoids unnecessary catalogue refreshes | 2 | Automated utility coverage; full offline/online device cycle pending | [offlineUtils.test.ts](./src/features/countries/offlineUtils.test.ts), [DiscoveryScreens.tsx](./src/features/discovery/DiscoveryScreens.tsx) | 1–1.7 |

### 5. Offline-first behavior — 10 marks

| Requirement | Available marks | Status | Direct evidence / verification | Estimated marks |
|---|---:|---|---|---:|
| Cached catalogue hydrates before network refresh | 2 | Implemented | [DiscoveryScreens.tsx](./src/features/discovery/DiscoveryScreens.tsx), [countriesSlice.ts](./src/features/countries/countriesSlice.ts) | 1.5–2 |
| Cached records remain when a refresh fails | 2 | Automated utility coverage | [offlineUtils.test.ts](./src/features/countries/offlineUtils.test.ts) | 1.5–2 |
| Offline and stale-data state is visible to the user | 1 | Implemented | [DiscoveryScreens.tsx](./src/features/discovery/DiscoveryScreens.tsx) | 0.7–1 |
| Reconnect triggers a bounded refresh rather than repeating on every online event | 2 | Automated utility coverage; device event behavior unverified | [offlineUtils.ts](./src/features/countries/offlineUtils.ts), [offlineUtils.test.ts](./src/features/countries/offlineUtils.test.ts) | 1–1.7 |
| Previously saved destinations remain usable offline | 2 | Implemented; physical restart not verified | [FavouritesScreen.tsx](./src/features/favourites/FavouritesScreen.tsx), local storage repositories | 1.2–1.8 |
| Airplane-mode restart and reconnection are captured as evidence | 1 | Missing manual evidence | Student device test and screenshots required | 0 |

### 6. UI, accessibility, and responsive design — 10 marks

| Requirement | Available marks | Status | Direct evidence / verification | Estimated marks |
|---|---:|---|---|---:|
| TerraQuest visual identity, theme tokens, and responsive layout are retained | 2 | Implemented | [theme/](./src/theme/), feature screens | 1.5–2 |
| Safe areas/status bar and keyboard handling avoid obscured auth controls | 2 | Implemented in source; physical iOS/Android states unverified | [AppNavigator.tsx](./src/navigation/AppNavigator.tsx), [AuthScreens.tsx](./src/features/auth/AuthScreens.tsx) | 1–1.7 |
| Small-phone tab labels and touch targets are adapted for narrow widths | 1.5 | Implemented; device-width screenshots pending | [AppNavigator.tsx](./src/navigation/AppNavigator.tsx) | 1–1.4 |
| Forms and long screens scroll and present loading/error/empty states | 1.5 | Implemented; manual keyboard validation pending | Auth, discovery, and feature screens | 1–1.4 |
| Controls expose accessible roles, labels, and selected states | 1.5 | Implemented in primary navigation and controls; screen-reader pass unverified | [AppNavigator.tsx](./src/navigation/AppNavigator.tsx), feature controls | 0.8–1.3 |
| Dark/light/system appearance works and preference persists | 1.5 | Implemented; device restart verification pending | [ThemeProvider.tsx](./src/theme/ThemeProvider.tsx), [ProfileScreen.tsx](./src/features/profile/ProfileScreen.tsx) | 1–1.4 |

### 7. Code quality and validation — 15 marks

| Requirement | Available marks | Status | Direct evidence / verification | Estimated marks |
|---|---:|---|---|---:|
| TypeScript typecheck passes | 3 | Final task-run result pending | `npm run typecheck` | 0–3 |
| Meaningful focused tests cover auth/session and offline behavior | 4 | New focused tests pass; full suite result pending | [dummyJsonAuth.test.ts](./src/services/api/dummyJsonAuth.test.ts), [backendApiProviderIsolation.test.ts](./src/services/api/backendApiProviderIsolation.test.ts), [offlineUtils.test.ts](./src/features/countries/offlineUtils.test.ts) | 2.5–4 |
| ESLint passes | 2 | Final task-run result pending | `npm run lint` | 0–2 |
| Backend tests and build pass | 2 | Not rerun in this task; database-backed runtime not established | `npm --prefix backend test`, `npm --prefix backend run build` | 0–1.5 |
| Expo Doctor and Android export/bundle pass | 2 | Final task-run result pending | `npx expo-doctor`, `npx expo export --platform android` | 0–2 |
| Changes preserve existing users/data and do not weaken authentication | 2 | Source-level change; cross-account/device behavior still needs manual review | Provider-isolated tokens and no schema/data reset in this change | 1–1.8 |

### 8. Official bonus: persistent dark mode — 5 bonus marks

| Requirement | Available marks | Status | Direct evidence / verification | Estimated marks |
|---|---:|---|---|---:|
| User can select and apply light/dark/system appearance | 2 | Implemented | [ProfileScreen.tsx](./src/features/profile/ProfileScreen.tsx), [ThemeProvider.tsx](./src/theme/ThemeProvider.tsx) | 1.5–2 |
| Theme choice persists locally and is restored | 2 | Implemented; physical restart unverified | AsyncStorage preference hydration and update in Profile | 1–1.7 |
| Theme behavior is shown in a real device capture | 1 | Missing | Add an actual screenshot or demo segment | 0 |

### 9. Documentation and submission assets — 5 marks

| Requirement | Available marks | Status | Direct evidence / verification | Estimated marks |
|---|---:|---|---|---:|
| README explains project, stack, architecture, flows, and setup | 1 | Updated; student must review for accuracy | [README.md](./README.md) | 0.7–1 |
| Manual setup lists exact environment and run instructions | 1 | Updated; student must test on their machine | [MANUAL_SETUP.md](./MANUAL_SETUP.md) | 0.7–1 |
| Architecture and API/auth boundaries are documented | 1 | Updated | [docs/architecture.md](./docs/architecture.md) | 0.7–1 |
| AI use is disclosed without invented student reflection | 1 | Updated; student-authored reflection still required | [AI_USAGE.md](./AI_USAGE.md) | 0.5–0.8 |
| Required screenshots are genuine and complete | 1 | Partial: Explore, Atlas, and Japan details exist; Login, Favourites, offline screenshots missing | [docs/screenshots/](./docs/screenshots/) | 0.5–0.7 |

### 10. Demonstration — 5 marks

| Requirement | Available marks | Status | Direct evidence / verification | Estimated marks |
|---|---:|---|---|---:|
| Short technical and feature walkthrough is planned | 1 | Guide created; no recording claimed | [DEMO_GUIDE.md](./DEMO_GUIDE.md) | 0.5–1 |
| Student records a maximum three-minute genuine demo of key flows and offline behavior | 4 | Missing manual deliverable | Record and submit an actual device capture | 0 |

## Provisional mark range

**Estimated compulsory marks: 66–86 / 100. Estimated bonus: 3–4 / 5.** This wide range reflects source-only evidence, unrerun full checks, missing screenshots/video, and unverified physical-device behavior. It is not a prediction or guarantee of the instructor's grade. Recalculate after the final validation output and student device testing.

## Project structure and key files

```text
src/
  app/                 Redux store, preferences, typed hooks
  features/            Auth, discovery, countries, favourites, travel, media, profile
  navigation/          Typed stack and five-tab navigation
  services/api/        Backend, DummyJSON, country and provider clients
  services/storage/    Secure session storage and local persistence adapters
  shared/              Shared UI, hooks, utilities, types
  theme/               Theme provider, tokens, responsive layout helpers
backend/
  src/                 NestJS modules, REST controllers and services
  prisma/              Prisma schema and checked-in database migrations
docs/screenshots/      Three existing real screenshots
```

## Architecture decisions to explain during marking

1. **Keep the existing backend auth as default; make DummyJSON opt-in.** This preserves existing accounts, API sessions, and authenticated data services while meeting the external-auth demonstration need.
2. **Separate credentials by provider.** A DummyJSON token is not accepted by TerraQuest's API. The client therefore keeps separate secure-storage keys and omits old backend credentials/cookies in DummyJSON mode.
3. **Local-first data.** SQLite on native and IndexedDB on web allow cached countries/favourites to remain usable when the network is unavailable; reconnect logic is limited to an offline-to-online transition.
4. **No fabricated provider success.** Free provider outages and simulated DummyJSON registration are disclosed; offline fallbacks use saved/local data instead of pretending live results are available.

## Student walkthrough and self-evaluation

1. Install dependencies and follow [MANUAL_SETUP.md](./MANUAL_SETUP.md); state which authentication mode and optional keys you configured.
2. Sign in, open Explore, search/filter for a country, open details, favourite it, and navigate to the Favourites tab.
3. Demonstrate another flow such as Atlas, dark mode, or a feature that you have personally verified.
4. Turn on airplane mode and show only records that were previously cached. Reconnect and show actual refresh/sync feedback.
5. Explain the four architecture decisions above in your own words. Do not read generated prose as a substitute for understanding.
6. Submit the real screenshots and demo recording requested by the course. Do not describe browser/export results as physical-device tests.

## Submission blockers

- Capture Login, Favourites, and offline-mode screenshots on the target device.
- Record and submit the actual short demo.
- Personally verify Android login/session restoration, offline restart/reconnect, GPS permission/Live Radar, and any provider-dependent flow claimed in the demo.
- Add the student's own brief explanation of the implementation and a genuine post-output correction example if the rubric requires it. This report does not invent student opinions.
- Compare this mapping with the official assignment handout; it was not present in the repository.
