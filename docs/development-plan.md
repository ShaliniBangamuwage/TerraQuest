# TerraQuest Development Plan

## Scope
TerraQuest is an offline-first global discovery application for IN3210 Assignment 2 (Travel & Countries). Compulsory requirements take priority over bonus and optional features.

## Phases
1. Phase 0 — environment audit, architecture, tooling, and Expo migration
2. Phase 1 — design system, Redux, typed navigation, and providers
3. Phase 2 — authentication and secure session restoration
4. Phase 3 — REST Countries list and detail flows
5. Phase 4 — favourites, SQLite cache, connectivity, and reconnection
6. Phase 5 — Offline Travel Vault, search, and filtering
7. Phase 6 — persistent dark mode, comparison, collections, and utilities
8. Phase 7 — visual, accessibility, and responsive refinement
9. Phase 8 — tests, security review, and offline verification
10. Phase 9 — documentation, screenshots, and demonstration

## Phase 0 — Expo migration
- React Native CLI entry, Babel, Metro, Jest, ESLint, TypeScript, and package scripts migrated to Expo SDK 58.
- Expo SDK 58 matches React 19.3.0 and React Native 0.88.1.
- The project, existing source structure, uncommitted workspace files, Git metadata, assignment docs, and native folders were retained.
- Expo SecureStore, Expo SQLite, Expo Network, and Expo Go-compatible navigation dependencies are configured.
- The existing Android SDK/NDK settings are intentionally unchanged; Gradle troubleshooting is not part of this Expo Go workflow.
- TerraMind implementation was not present in the starting files. Its service boundary is documented pending an API contract.

## Phase 1 — design, state, navigation, and providers
- Semantic light/dark Neo-Expedition tokens and a system-aware theme provider are in place.
- Redux Toolkit preference state and typed Redux hooks/store are in place.
- A typed root stack and five-tab navigation shell are in place.
- App providers initialize Safe Area, Gesture Handler, Redux, and versioned SQLite.
- SecureStore session storage functions are in place for the authentication phase.
- Durable theme preference is deferred to Phase 6; current appearance follows the system or in-memory preference.

## Dependency choices
Use Expo SDK-matched package versions via `npx expo install` for native Expo modules. Expo Network replaces a direct NetInfo dependency; Expo SecureStore replaces native keychain packages; Expo SQLite replaces direct SQLite bindings. Add custom native modules only with a documented need and an Expo development build plan.

## Verification gates
Run `npm run typecheck`, `npm run lint`, and focused Jest tests after each phase. Verify the app bundles in Expo Go and smoke-test offline behavior when its feature is implemented. No Gradle/NDK build is required to start the Expo Go workflow.
