# AI Usage Disclosure

## Statement

AI assistance was used to inspect, implement, test, and document parts of TerraQuest. The student must review the source, understand the architecture, personally validate the app on the target device, and make the final submission decisions. This record distinguishes source-level checks from live services and physical-device tests.

## AI-assisted work in the current implementation

AI assistance contributed to:

- The optional DummyJSON authentication adapter and provider selection, while retaining TerraQuest's existing backend authentication as the default.
- The cinematic welcome, login, and registration experience, including an offline-bundled destination carousel, safe-area-aware layouts, and licensed photo provenance.
- Optional Google OpenID sign-in for web and Android development builds, with backend ID-token verification, verified-email checks, duplicate-account rejection, and persistent TerraQuest sessions.
- Secure token-key separation between authentication providers and protection against sending a previous TerraQuest session with DummyJSON-mode requests.
- The dedicated Favourites tab, retaining the existing stack destination and header entry point.
- Offline catalogue cache hydration, reconnect detection, and focused regression tests.
- README, setup, architecture, demo, and compliance documentation.

AI-generated code and prose should be reviewed by the student. Do not claim that a generated explanation represents the student's own understanding.

## Student direction and correction record

The user explicitly directed that DummyJSON must be added alongside the existing authentication system, not replace or delete it, and that existing users and functionality must be preserved. The implementation therefore defaults to the backend provider, keeps the two token namespaces separate, and makes DummyJSON opt-in. The reason is the user's stated requirement to satisfy the assignment integration without losing existing TerraQuest accounts or backend features.

This is recorded as a student-directed implementation constraint, not as a post-generation correction. If the assignment specifically requires an example of the student correcting an AI-generated answer after reviewing it, the student must add a genuine example in their own words here; none has been invented.

## Provider and persistence limitations

- The default backend provider retains TerraQuest's PostgreSQL account, refresh-session, and authenticated data flows.
- DummyJSON login uses its public demo accounts. Its `/users/add` response is simulated and does not create persistent users.
- Native DummyJSON access/refresh tokens use Expo SecureStore. The cached profile is non-sensitive; tokens are not stored in AsyncStorage.
- DummyJSON web sessions are not persisted because the browser provider has no secure token store.
- DummyJSON credentials are not TerraQuest backend credentials; backend-only features require backend authentication.
- Google sign-in is optional and uses Google OAuth identity only; it does not add Maps, Places, Calendar, Drive, or Gmail APIs, automatic account linking, billing, or payment-card requirements. External Google Maps links are navigation links only.

## Verification record

Current checks: frontend TypeScript passed; frontend lint completed with seven existing warnings and no errors; frontend tests passed (17 suites, 55 tests); backend TypeScript and build passed; backend tests passed (10 suites, 44 tests); Android Expo export passed. The OAuth credentials are not configured, so actual Google-provider sign-in has not been exercised. Browser screenshot capture was unavailable because no browser executable was installed in this environment. These checks do not prove physical-device behavior.

The repository currently contains genuine Explore, Atlas, and Japan-details screenshots, but not welcome, login, registration, Favourites, or offline-mode captures. The student still needs to capture those on the target device, record the short demo, and personally test Android session restoration, Google sign-in after configuring credentials, GPS permission, offline restart/reconnect, local backup import/export, and media playback.

## Student review notes to complete

Before submitting, write a short first-person explanation of:

1. How TerraQuest stores and restores a backend session versus a DummyJSON session.
2. Why a DummyJSON account cannot authenticate to TerraQuest's protected backend endpoints.
3. What behavior you personally verified on a physical Android device, and what remains untested.

Do not copy an AI-written explanation as your own reflection.
