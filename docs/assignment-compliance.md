# Assignment Compliance Checklist

## Compulsory Requirements
| Area | Requirement | Status | Evidence |
|---|---|---|---|
| Authentication | Persistent registration/login, validation, secure session storage | Implemented, requires configured API/database | NestJS auth module, Prisma users/refresh sessions, Expo SecureStore, web HttpOnly cookies |
| Navigation | React Navigation auth and app flows, typed details parameters | Implemented | `src/navigation/AppNavigator.tsx` and typed route definitions |
| API | REST Countries list/details, validation and retry states | Implemented | REST client, Redux cache and country detail flow |
| State | Redux Toolkit, persistent favourites and collections | Implemented, sync requires configured API | account-scoped SQLite/IndexedDB repositories and `/users/me` API |
| Offline | Cached list, persistent favourites, banner, reconnect refresh | Implemented | SQLite/IndexedDB repositories and Expo Network listener |
| UI/UX | Neo-Expedition tokens, Feather icons, accessibility and responsive layouts | Implemented | `src/theme`, shared components and feature screens |
| Code quality | Strict TypeScript, meaningful tests, lint | Pending final validation | root and backend TypeScript/Jest scripts |
| Git/docs | Public repository, feature commits and documentation | Local Git initialized | project documentation |
| Demonstration | Maximum three-minute technical and feature walkthrough | Planned | `docs/demo-script.md` to be added |
| TerraMind AI | Secure server-backed AI with offline recommendations | Implemented; live Groq requires configuration | authenticated NestJS `/api/ai/chat`, server-only Groq key, conversation persistence and labelled local fallback |

## Bonus
Persistent light/dark/system theme preference is selected as the official bonus feature.

## Phase 0 Evidence
- Migrated the app entry, Babel, Metro, Jest, ESLint, TypeScript, and scripts to Expo SDK 58.
- Expo SDK 58's package matrix matches React 19.3.0 and React Native 0.88.1.
- Preserved the existing source structure and native Android/iOS folders; Android SDK/NDK configuration was not changed.
- Expo SQLite and Expo SecureStore are configured for Expo Go.
- Jest, ESLint, and TypeScript validation are recorded after the migration in the project change history/worktree.

## Remaining Work
Live database, authenticated Groq response, physical-device behavior and final automated validation depend on local service configuration and must be confirmed before submission.
