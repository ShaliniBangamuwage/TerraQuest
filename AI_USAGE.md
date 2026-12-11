# AI Usage Disclosure

## Honesty Statement
AI assistance is permitted for this assignment. This file is an honest record and must be updated incrementally with actual interactions. It must not imply unperformed work or student approval.

## Scope During Development
AI assistance was used for architecture decisions, code implementation, tests, documentation, and debugging in the TerraQuest Expo application and NestJS API. The changes include PostgreSQL/Prisma persistence, Argon2/JWT session flows, account-scoped offline repositories, and a server-side Groq integration. The project still requires local configuration and validation against PostgreSQL and a valid Groq key; this disclosure does not claim that those live services were available or tested.

The latest UI work adds the supplied TerraQuest logo, Pixabay-backed attributed photography, server-cached media endpoints, a portrait travel-video feed, four-tab navigation, and a persistent floating TerraMind assistant with country/reel context. The assistant now minimizes when navigating into TerraReels, while the reel's contextual action can still open it; conversation history remains available.

## Verification and corrections
The AI-assisted implementation was iterated after code-edit failures and incomplete account-scoping changes. A previously reported frontend Jest run passed seven tests, but that result predates the current backend integration and does not validate the current worktree. Current frontend/backend verification results and any service limitations are recorded in the project handoff; students must review, understand, and validate generated changes before submission.

## Recent implementation corrections
The latest follow-up corrected several gaps discovered in `FEATURE_AUDIT.md`: country search now includes capital names; the Atlas coordinate layer has bounded zoom and directional pan controls; collection renames are stored locally and queued for authenticated synchronization; and unmapped reels offer a route to country discovery instead of a disabled action. Discovery also selects a daily featured country from the live catalogue, exposes subregion filters, and shows country coordinates. Cache clearing removes the cached country catalogue and media metadata while preserving favourites, collections, and queued interactions. The architecture document was corrected to describe the actual four-tab navigation.

The TerraQuest 4.0 implementation work added foreground Live Radar, server-adapter boundaries for Google Places/Routes/Translation, offline trips and destination packs, a travel wallet, guardian, translator and digital passport. These additions use real device location and persisted user records; no synthetic travel, emergency or advisory data is presented as verified live information.

On 2026-12-11, the latest implementation pass passed 18 frontend Jest tests, 21 backend Jest tests, frontend and backend type checks, the backend Nest build and an Android Expo export. Expo Doctor passed with the appConfig native-sync check explicitly disabled because native projects are intentionally CNG-managed. Prisma migrate status reports the database schema as up to date; live travel endpoints still depend on PostgreSQL availability. GPS permission and physical-device persistence require Android testing and are not claimed from emulator or export-only checks.

## Current validation
On 2026-12-11, frontend type checking, ESLint and 13 frontend tests passed. Backend type checking, 21 Jest tests and a Nest build passed. An Android Expo export bundle completed successfully. Expo Doctor also identified configuration/dependency cleanup work, and Expo package alignment and the app-config schema fix were applied before final submission checking.

The app uses Neon or another configured PostgreSQL database where available. Database-backed synchronization, personal-device behavior and provider-dependent live responses may remain unavailable if those services or credentials are not present on the submission machine. The official Pixabay terms page returned HTTP 403 to the documentation fetch, so offline video caching was not implemented because provider permission could not be established. Physical-device behavior and manual demonstration recording were not performed.
