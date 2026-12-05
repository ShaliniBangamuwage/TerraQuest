# AI Usage Disclosure

## Honesty Statement
AI assistance is permitted for this assignment. This file is an honest record and must be updated incrementally with actual interactions. It must not imply unperformed work or student approval.

## Scope During Development
AI assistance was used for architecture decisions, code implementation, tests, documentation, and debugging in the TerraQuest Expo application and NestJS API. The changes include PostgreSQL/Prisma persistence, Argon2/JWT session flows, account-scoped offline repositories, and a server-side Groq integration. The project still requires local configuration and validation against PostgreSQL and a valid Groq key; this disclosure does not claim that those live services were available or tested.

The latest UI work adds the supplied TerraQuest logo, Pixabay-backed attributed photography, server-cached media endpoints, a portrait travel-video feed, four-tab navigation, and a persistent floating TerraMind assistant with country/reel context. The assistant now minimizes when navigating into TerraReels, while the reel's contextual action can still open it; conversation history remains available.

## Verification and corrections
The AI-assisted implementation was iterated after code-edit failures and incomplete account-scoping changes. A previously reported frontend Jest run passed seven tests, but that result predates the current backend integration and does not validate the current worktree. Current frontend/backend verification results and any service limitations are recorded in the project handoff; students must review, understand, and validate generated changes before submission.

## Current validation
The current frontend standalone runtime plan passed all four assertions: TypeScript, ESLint, 11 Jest tests, and an Expo Web HTTP probe. The NestJS backend compiled after the cross-origin image policy change; the previously run backend suite passed 15/15 tests. The backend health endpoint returned `ok`, and Expo Web remained available on port 8081.

Browser verification confirmed the populated Explore dashboard and destination photography, the four navigation tabs, the TerraReels player and embedded TerraMind action, and the mobile floating assistant. The assistant panel minimized on navigation to TerraReels, reopened from the reel action, retained conversation history, and rendered its expanded mobile layout. An authenticated online TerraMind conversation returned a response in the web UI; this run did not independently verify the Groq provider response. A direct Pixabay photo-search probe returned HTTP 429, although previously loaded photos and the reel rendered in the browser. Physical-device behavior was not tested.
