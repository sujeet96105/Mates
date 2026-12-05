# Bill Buddy

Split shared expenses with friends: log who paid, see who owes whom, and settle up with the fewest payments.
Android app built with React Native 0.80 and Firebase. ("Mates" is the internal project and component name; the published app is **Bill Buddy**, package `com.billbuddy.app`.)

## Features
- Email/password accounts (Firebase Auth, persisted with AsyncStorage)
- Expense sessions (trips/groups), each with its own friends, categories and expenses, synced live from Firestore with an offline cache
- Per-person balances and recommended settlements
- Category/date filters and spending insights
- PDF export (saved to Downloads via a native module, with a notification to open it)
- Account and data deletion (in-app plus a Cloud Function backstop)
- AdMob banner and native ads
- Floating quick-add bubble (Android overlay service). **Disabled for release**; see "Floating bubble" below.

## Project layout
| Path | What it is |
|---|---|
| `index.js`, `App.tsx`, `App.styles.ts` | Entry point, app shell, tabs, header |
| `AppStateProvider.tsx` | App state: Firestore listeners, cache, expense/session/friend actions |
| `src/domain/` | Pure types and balance/settlement maths (unit-tested) |
| `AuthProvider.tsx`, `AuthScreens.tsx` | Auth context and screens |
| `firebase.ts` | Firebase init, auth helpers, account data deletion |
| `*Tab.tsx`, `UserProfile.tsx` | Screens |
| `pdfExport_clean.ts`, `src/native/PdfSaver.ts` | PDF generation and the native save bridge |
| `src/native/FloatingBubble.ts`, `useBubbleSettings.ts` | Floating bubble bridge (feature disabled) |
| `android/app/src/main/java/com/billbuddy/app/` | Kotlin native modules (PdfSaver, FloatingBubble) |
| `functions/` | Firebase Cloud Function: deletes user data when an Auth user is deleted |
| `docs/` | Privacy policy and account-deletion pages |

### Firestore data model
- `users/{uid}`: profile (friends, categories)
- `users/{uid}/sessions/{sessionId}`: expense sessions (each with its own friends)
- `expenses/{id}`: expenses, keyed by `userId` and `sessionId`

Older accounts may still have legacy data in `users/{uid}/expenses`, `users/{uid}/trips/*/expenses` and top-level `sessions`. The app no longer reads these; account deletion still cleans them up.

## Setup
Requirements: Node 18+, JDK 17, Android SDK (see the [React Native environment guide](https://reactnative.dev/docs/set-up-your-environment)).

```sh
npm install
```

Secret files are **not** in git. Put them in place before building:

1. `android/app/google-services.json`: download it from the Firebase console.
2. `android/gradle.properties`: copy it from `android/gradle.properties.example` and fill in the release signing values.
3. `android/app/key`: the upload keystore (release builds only).

## Run
```sh
npm start          # Metro
npm run android    # build and install a debug build
```

Release bundle:
```sh
cd android && ./gradlew bundleRelease
```

## Test and lint
```sh
npm test
npm run lint
npx tsc --noEmit
```
Native modules and Firebase are mocked in `jest.setup.js`.

## Cloud Functions
```sh
npm --prefix functions install
firebase deploy --only functions
```

## Floating bubble
The quick-add overlay is implemented but switched off. To turn it on:
1. Uncomment the bubble permissions and `<service>` in `android/app/src/main/AndroidManifest.xml`.
2. Uncomment the toggle in `UserProfile.tsx`.
3. In Play Console, complete the special-use foreground service and overlay declarations.
