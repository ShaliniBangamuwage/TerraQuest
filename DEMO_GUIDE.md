# TerraQuest 3-minute demonstration guide

This is a recording plan, not evidence that a demo has been recorded. Capture the real app on the target Android device, use your own test account, and do not show passwords, tokens, private messages, or fabricated provider results.

## Preparation

- Start the backend and Expo Go using [MANUAL_SETUP.md](./MANUAL_SETUP.md).
- Use backend authentication for backend-synced features. DummyJSON mode is suitable for demonstrating its login endpoint, but does not authenticate TerraQuest backend routes.
- Ensure the country catalogue has loaded and save one country to Favourites before switching offline.
- Test airplane mode and connectivity before recording; avoid claiming an offline state unless the phone is genuinely disconnected.
- Keep the recording within three minutes and show taps/navigation as well as the final screens.

## Suggested recording (2:45 maximum)

| Time | Show | Narration / action |
|---|---|---|
| 0:00–0:15 | Welcome and sign-in | Introduce TerraQuest and state which auth provider is configured. Sign in with a prepared test account; never expose the password. |
| 0:15–0:45 | Explore | Show the country catalogue, search or region filter, open a country profile, and point out its live data and cached/offline indicator. |
| 0:45–1:10 | Favourites | Save or open a country in the Favourites tab. Explain that it is stored locally for offline access. |
| 1:10–1:35 | Atlas and theme | Open Atlas, show a country marker, then demonstrate the saved light/dark/system appearance if time permits. |
| 1:35–2:10 | Genuine offline check | Enable airplane mode, return to the saved country/Favourites view, and show that the previously cached record remains available. Do not present live providers as offline. |
| 2:10–2:35 | Reconnect | Restore connectivity and show the actual refresh state. Mention any provider or backend limitation visible on screen. |
| 2:35–2:45 | Close | Recap the offline-first behavior and identify any manual setup or remaining limitation honestly. |

## Evidence to retain

Save the unedited recording to the location requested by the course. Capture separate real screenshots of Login, Favourites, and offline mode; current repository screenshots cover Explore, Atlas, and Japan details only. Do not add a screenshot to the repository until it has actually been captured from the target app/device.

## Technical walkthrough prompts

If asked to explain the implementation, point to:

- Provider selection and dispatch: `src/services/api/authProviderMode.ts` and `src/services/api/authProvider.ts`.
- Backend session, token refresh, and protected request handling: `src/services/api/backendApi.ts`.
- DummyJSON adapter and separate secure token namespace: `src/services/api/dummyJsonAuth.ts` and `src/services/storage/secureSessionStorage.ts`.
- Favourites persistence and navigation: `src/features/favourites/` and `src/navigation/AppNavigator.tsx`.
- Offline catalogue state and reconnect behavior: `src/features/countries/` and `src/features/discovery/DiscoveryScreens.tsx`.

Explain these files in your own words; the list is a prompt, not a substitute for understanding them.
