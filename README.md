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
- Floating quick-add bubble (Android overlay): add an expense from any app; see below

## Project layout
| Path | What it is |
|---|---|
| `index.js` | Entry point; registers the app and the bubble's background sync |
| `src/app/` | `App.tsx` (providers, sign-in check), `MainApp.tsx` (header, tabs, ad banner) |
| `src/screens/` | Screens, pages and sheets |
| `src/ui/` | Shared UI: kit, icons, dialogs, splash, loading skeletons, ad card |
| `src/state/` | Context providers: auth, groups/expenses, pool and loans, sharing, bubble |
| `src/domain/` | Pure types and money maths (unit-tested) |
| `src/data/` | Firestore writes: expenses, invitations and shared groups |
| `src/services/` | Firebase init and account deletion, PDF export, notifications |
| `src/theme/`, `src/config/`, `src/guide/` | Colours, ad unit ids, in-app guide text |
| `src/native/`, `src/bubble/` | Bridges to the Kotlin modules; bubble queue sync |
| `firestore.rules` | Security rules (publish in Firebase Console) |
| `notes/`, `store/` | Internal notes; Play Store release notes |
| `old-screens/` | Screens from before the redesign; not used by the app |
| `android/app/src/main/java/com/billbuddy/app/` | Kotlin native modules (PdfSaver, FloatingBubble) |
| `functions/` | Firebase Cloud Function: deletes user data when an Auth user is deleted |
| `docs/` | Privacy policy and account-deletion pages |

### Firestore data model
- `users/{uid}`: profile (friends, categories)
- `users/{uid}/sessions/{sessionId}`: groups (friends, pool, loans, and `members` who joined)
- `users/{uid}/joined/{sessionId}`: groups of other people this user joined
- `invites/{sessionId}_{email}`: open invitations
- `expenses/{id}`: expenses, keyed by `userId` (group owner) and `sessionId`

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

## Floating quick-add bubble (Android)
Opt-in from **Profile > Features > Floating Quick-Add Bubble**. A small chat-head floats over other apps; tap it to add an expense without opening Bill Buddy.

- **Permission:** turning it on shows a short explanation, then opens Android's "Display over other apps" screen. The toggle only turns on once the permission is granted, and it turns off automatically if the permission is revoked.
- **Bubble:** drag to move; it snaps to the nearest edge, fades when idle, and only takes touches on itself, so apps and games underneath keep working. Drag it onto the bottom zone to hide it; it comes back from the notification's "Show" action or the next time you open Bill Buddy. "Turn off" in the notification switches the feature off.
- **Saving:** the form uses the active session's friends and categories. Expenses are saved by `BubbleProvider` through `src/data/expenseRepository.ts`, the same code the in-app form uses. If the app isn't running, the bubble queues the expense and it syncs the next time Bill Buddy opens.
- **Reboot:** `BootReceiver` restarts the bubble only if it was left on and the permission is still granted.

| File | Role |
|---|---|
| `src/state/BubbleProvider.tsx` | App-wide controller: toggle state, permission flow, saves, queue sync |
| `src/native/FloatingBubble.ts` | JS wrapper for the native module |
| `android/.../bubble/FloatingBubbleService.kt` | Overlay service: bubble, form, notification |
| `android/.../bubble/FloatingBubbleModule.kt` | React Native bridge |
| `android/.../bubble/BubblePrefs.kt` | On/off flag, user context, offline queue |
| `android/.../bubble/BootReceiver.kt` | Restart after reboot or app update |

**Play Console:** before releasing, complete the foreground service declaration (type *special use*, with a short video of the bubble) and make sure the store listing and privacy policy mention the overlay feature.
