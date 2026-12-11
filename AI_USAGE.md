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

Earlier sessions reported successful focused tests, builds, exports, and a Prisma migration-status check. Those results are historical and do not verify the current migration state. GPS permission and physical-device persistence require Android testing and are not claimed from export-only checks.

The app uses Neon or another configured PostgreSQL database where available. Database-backed synchronization, personal-device behavior and provider-dependent live responses may remain unavailable if those services or credentials are not present on the submission machine. The official Pixabay terms page returned HTTP 403 to the documentation fetch, so offline video caching was not implemented because provider permission could not be established. Physical-device behavior and manual demonstration recording were not performed.

The latest TerraReels continuation adds a one-item adjacent video preload, duplicate exclusion across refreshes and pages, playback loading/error/skip states, and an optional Freesound soundtrack search/playback path. Soundtrack results are accepted only when the provider marks them CC0; audio remains streamed and is not cached. A server-side `FREESOUND_API_KEY` is optional, and no credentials were exposed to the client. Expo Audio is configured without microphone access or background playback. Actual audible playback still requires device/browser testing.

## 2026-12-11 implementation and validation update

AI assistance added a server-side Google account-linking flow and a Profile integration screen for Calendar read access, confirmed private Drive backup/restore, and consented Gmail message preview. The flow uses fixed redirects, one-time server state, PKCE, encrypted OAuth tokens, refresh and revocation. It links Google services to an existing TerraQuest account; it does not implement Google Sign-In. Calendar changes are not written back to Google, and Gmail messages are previewed rather than imported. Google OAuth credentials were not configured, so no live provider flow is claimed.

This pass also repaired the offline exchange-rate storage exports, strict optional GPS/location types, and offline TerraMind intent matching when context records contain the same keywords as the user prompt. Final frontend validation passed typechecking and 32 tests across 11 suites. ESLint exited successfully with five warnings and no errors. Backend typechecking, 37 tests across 10 suites, and the Nest build passed. Prisma validate/generate, Expo Doctor (19/19 checks; app-config sync check disabled), and Android Expo export passed.

Prisma migration status/deployment, Neon connectivity, browser interaction, Google API responses, and physical Android GPS/restart/reconnect behavior were not verified. Browser validation was attempted but the Playwright Chromium executable was unavailable; no browser-specific pass is claimed. No physical-device test or offline map license/provider was available. These results do not replace the historical observations above and do not certify every backlog feature.
