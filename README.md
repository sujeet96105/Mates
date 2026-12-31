# Bill Buddy

Split shared expenses with friends: log who paid, see who owes whom, and settle up with the fewest payments.
Android app built with React Native 0.80 and Firebase. ("Mates" is the internal project and component name; the published app is **Bill Buddy**, package `com.billbuddy.app`.)

## Features
- Email/password accounts (Firebase Auth, persisted with AsyncStorage)
- Expense sessions (trips/groups), each with its own friends, categories and expenses, synced live from Firestore with an offline cache
- Per-person balances and recommended settlements
- Category/date filters and spending insights
- PDF export (saved to Downloads via a native module, with a notification to open it)
- Password-confirmed account deletion with a separate Spark-compatible cleanup job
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
| `android/app/src/main/java/com/billbuddy/app/` | Kotlin native modules (PdfSaver, FloatingBubble) |
| `functions/` | Node maintenance job for confirmed account deletions |
| `docs/` | Privacy policy and account-deletion pages |

### Firestore data model
- `users/{uid}`: profile (friends, categories)
- `users/{uid}/sessions/{sessionId}`: groups (friends, pool, loans, and `members` who joined)
- `users/{uid}/joined/{sessionId}`: groups of other people this user joined
- `invites/{sessionId}_{email}`: open invitations
- `expenses/{id}`: expenses, keyed by `userId` (group owner) and `sessionId`

Older accounts may still have legacy data in `users/{uid}/expenses`, `users/{uid}/trips/*/expenses` and top-level `sessions`. The app no longer reads these; account deletion still cleans them up.

### Account deletion on Firebase Spark

Deploy the `accountDeletionRequests` rule in `firestore.rules` and configure the maintenance job before releasing this client. No Firebase Functions deployment is needed. A request alone never authorizes erasure. The client reauthenticates, records the request, then calls Firebase Auth to delete the signed-in account. Only after Auth succeeds does it clear that user's local outbox and bubble queue on this device.

The job waits at least two hours after the request, then looks up the UID using Firebase Admin in the same project. Only `auth/user-not-found` permits cleanup. A disabled or active account retains its data. After 24 hours only its stale request is removed. Lookup failures defer cleanup. An interrupted cleanup keeps its request for retry. Records in groups owned by other people stay with those groups. Until cleanup runs, account data remains in Firestore and groups may still be accessible to their members.

Use one of these options, within your Firestore quotas.

1. On a trusted machine, use Node 22 and Application Default Credentials for a dedicated account in the Bill Buddy project with Firebase Authentication Viewer and Cloud Datastore User access. Run `npm ci --prefix functions --ignore-scripts` once. Run `npm --prefix functions run preview` for counts, then `npm --prefix functions run cleanup` for verified requests. Repeat regularly. Never bundle credentials with the app.
2. [Bill Buddy account cleanup](https://github.com/sujeet96105/Mates/actions/workflows/account-cleanup.yml) runs at 04:27 UTC (09:57 India time), subject to GitHub scheduling delays. Manual runs and pushes touching the workflow or worker use a read-only service account. Google Workload Identity Federation restricts access to this repository, owner, workflow and main branch. Only a scheduled run can use the dedicated cleanup account. The cleanup step requires a successful preview. Set the repository Actions variable `CLEANUP_PAUSED` to `true` to skip deletion on future runs, or disable the entire workflow. Monitor job failures and GitHub's inactivity suspension. No private key is needed.

Local tests use project `demo-billbuddy`. Start Auth on 127.0.0.1 port 9099 and Firestore on 127.0.0.1 port 18932 with this project's rules. Run `node scripts/check-firestore.cjs` and `node scripts/check-deletion.cjs`.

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

## Managing Firestore storage

Open Expenses → History → Manage storage as the wallet owner. The preview covers the selected wallet independently of search and history filters. It shows document counts. Actual stored bytes also depend on field sizes and indexes.

- Each cleanup requires an online, synced snapshot and processes up to 180 original documents in one transaction. It reads the group and selected documents again, so cleanup itself uses reads, writes and deletes. Concurrent changes to the selection abort the transaction.
- Personal cleanup deletes only solo entries with a single participant. Group cleanup preserves the month, category, amount, payer and exact individual shares. Matching bills are replaced by locked summary rows dated on the last included day. Individual descriptions, creation details and day-level history are lost. The optional PDF is a report and cannot restore records.
- Pool expenses, contributions, closed months, loans, prior summaries and legacy expenses without a fixed split remain untouched. Deleting a group or account is a separate operation.
- Only the active wallet subscribes to expenses. Its complete history is still used for balance calculations. The other card shows the last monthly total seen in this app session when available. Switching wallets can trigger a new read.

### Optional index exemptions

The field overrides in [firestore.indexes.json](firestore.indexes.json) skip automatic indexes for unqueried fields, including nested loan and pool data. This file is a proposed set of exemptions. It does not describe all existing production indexes. Before deployment, export the project's current indexes, merge the overrides while preserving existing indexes and TTL policies, and check any other clients using the same collection names. Leave userId, sessionId and legacy id indexes enabled. The app works without deploying the overrides.
