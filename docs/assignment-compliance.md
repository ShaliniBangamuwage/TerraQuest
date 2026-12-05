# Assignment Compliance Checklist

## Compulsory Requirements
| Area | Requirement | Status | Evidence |
|---|---|---|---|
| Authentication | Persistent registration/login, validation, secure session storage | Implemented; native device behavior and full form validation remain unverified | NestJS auth module, Prisma users/refresh sessions, Expo SecureStore, web HttpOnly cookies; web session flow was exercised in the audit |
| Navigation | React Navigation auth and app flows, typed details parameters | Implemented and browser-verified | `src/navigation/AppNavigator.tsx`, typed route definitions, four tabs, header Favourites action and floating TerraMind |
| API | REST Countries list/details, validation and retry states | Implemented; all error/retry states were not induced | REST Countries proxy, Redux cache and country detail flow; live list and Japan detail returned successfully in the audit |
| State | Redux Toolkit, persistent favourites and collections | Implemented; collection synchronization remains unverified during database outages | Account-scoped SQLite/IndexedDB repositories and `/users/me` API; authenticated favourites were persisted in the audit |
| Offline | Cached list, persistent favourites, banner, reconnect refresh | Web behavior verified; native-device persistence remains unverified | SQLite/IndexedDB repositories, reconnect refresh and Expo Network listener |
| UI/UX | Neo-Expedition tokens, Feather icons, accessibility and responsive layouts | Responsive mobile/desktop layouts observed; screen-reader behavior and intermediate breakpoints remain unverified | `src/theme`, shared components and feature screens; visible subregion controls expose accessible roles, labels and selected state |
| Code quality | Strict TypeScript, meaningful tests, lint | Frontend typecheck and changed-file lint passed on 5 Dec 2026; no full suite was run | Root TypeScript/ESLint scripts and focused test results in `FEATURE_AUDIT.md` |
| Git/docs | Public repository, feature commits and documentation | Implemented; final submission demo remains outstanding | Public GitHub repository, `.gitignore`, README, architecture/compliance docs, `AI_USAGE.md`, and `docs/screenshots/` |
| Demonstration | Maximum three-minute technical and feature walkthrough | Planned | `docs/demo-script.md` to be added |
| TerraMind AI | Secure server-backed AI with offline recommendations | Online Groq response verified; offline fallback and durable chat history remain unverified/blocked | Authenticated NestJS `/api/ai/chat`, server-only Groq key, conversation persistence and labelled local fallback |

## Bonus
Persistent light/dark/system theme preference is selected as the official bonus feature.

## Phase 0 Evidence
- Migrated the app entry, Babel, Metro, Jest, ESLint, TypeScript, and scripts to Expo SDK 58.
- Expo SDK 58's package matrix matches React 19.3.0 and React Native 0.88.1.
- Preserved the existing source structure and native Android/iOS folders; Android SDK/NDK configuration was not changed.
- Expo SQLite and Expo SecureStore are configured for Expo Go.
- Jest, ESLint, and TypeScript validation are recorded after the migration in the project change history/worktree.

## Remaining Work

Obtain the original assignment handout and complete the remaining validation before submission. Neon availability blocks stable database-backed personalization and conversation-history verification; physical-device testing and a narrated demo are still pending. Pixabay video caching is intentionally excluded until provider terms permit it.
