# @libras/mobile

The Member mobile app: React Native with TypeScript, built with Expo SDK 58 (React Native 0.88, new architecture) and Expo Router, targeting an Android APK (ADR 0002). It talks only to the API (`apps/api`) and takes shared types from `@libras/shared`.

Today it has the welcome screen and the sign-up flow for all five Account Types (account type, name, the details that Account Type gives, username and password, email, emailed code, welcome). The details step is `student.tsx`, `faculty.tsx`, `ntp-employee.tsx`, `visitor.tsx` or `alumni.tsx` in `app/sign-up/`; `src/sign-up/request.ts` maps the Account Type to its step and builds its request. Faculty, NTP / Employee and UMAK Student share `src/sign-up/CollegeIdStep.tsx`. Faculty and NTP / Employee need an `@umak.edu.ph` email; Visitor and Alumni accept any. `libras://status` opens the developer screen that calls `GET /health`. `libras://e2e-sign-in` signs a Member in for the end-to-end tests, and exists only in an end-to-end test build (see End-to-end test).

## Layout

| Path | What |
| --- | --- |
| `app/` | Expo Router screens: one file is one route. `_layout.tsx` loads Montserrat and holds the navigation stack |
| `src/theme/tokens.ts` | Color, type, spacing and radius tokens, defined once from the Figma frames |
| `src/theme/motionPlan.ts`, `src/theme/motion.ts` | The Motion Thesis (DESIGN.md, Motion): durations, curves and the reduced-motion choices. Components read the system setting with `useReducedMotion()` (`src/hooks/`) |
| `src/api/client.ts` | The API client: every endpoint is a method, every failure is an `ApiError` |
| `src/auth/` | The Member's session: `AuthProvider` and `useAuth()` (`AuthContext.tsx`), the logic that renews it (`SessionManager.ts`) and where it is kept (`session-store.ts`, `expo-secure-store`); `e2eSignIn.ts` decides whether this build has the end-to-end test sign-in link |
| `src/config.ts` | `API_URL`, from `EXPO_PUBLIC_API_URL` (default `http://10.0.2.2:3000`, the emulator's alias for the host) |
| `src/components/`, `src/hooks/` | Shared components and hooks |
| `scripts/` | `build-apk.mjs`, `build-apk-hosted.mjs` and `e2e.mjs`, plus `env.mjs` which finds the Android toolchain and `apk-env.mjs` which sets `EXPO_PUBLIC_E2E` for each build |
| `.maestro/` | End-to-end flows (Maestro) |

## Signed-in screens and the navigation guard

Screens a Member sees only when signed in live in `app/(app)/` (the folder name is a route group: `app/(app)/(tabs)/home.tsx` is the route `/home`). The root `_layout.tsx` wraps the navigator in `AuthProvider` and mounts that group with `Stack.Protected guard={signedIn}`, and the welcome, sign-in, sign-up and forgot-password screens with `guard={!signedIn}`. Signing in or out flips the guard and expo-router moves the Member; a link to a protected route while signed out goes nowhere. A new Member screen is a file under `app/(app)/`, and it can call `useMember()` for the profile. An API call that needs the signed-in Member goes through `useAuth().request((accessToken) => api.something(accessToken))`, which renews the session once when the access token has expired and signs the Member out when it cannot be renewed. The session is kept in `expo-secure-store` (a native module: a rebuild of the APK is needed after adding it). If the server cannot be reached at launch with a stored session (a network failure, not an error it answers with), the app starts from the profile kept on the phone (`src/auth/sessionCheck.ts`, the offline read cache in `src/cache/`): read-only, with the kept My Books and Book pages under the Offline strip, while the Digital ID and every change wait for the network. It checks the session again every 15 s and when the app returns to the foreground; a refused session then signs out and wipes what was kept. With no kept profile it shows a retry screen instead of signing the Member out. The kept profile, like the rest of the cache, is wiped at sign-in, Sign out (account deletion too) and when the server refuses the session.

## Tabs and pushed screens

The signed-in app is a stack (`app/(app)/_layout.tsx`) with the tabs at the bottom and every other screen pushed over them:

- **Tabs** (`app/(app)/(tabs)/_layout.tsx`, expo-router's JavaScript `Tabs`): Home, My Books, Digital ID and Profile, under the floating tab bar `src/navigation/FloatingTabBar.tsx` (the approved Tier 3 preview: a white 70 pt pill 14 pt in from the sides, the active tab in blue). There is no drawer and no burger. Android's back button on another tab returns to Home (`backBehavior="firstRoute"`). A tab screen leaves `useTabBarSpace()` of room under its content, and can hide the bar with `useHideTabBar(true)` (`src/navigation/TabBarVisibility.tsx`, for example Home's search mode); the bar also steps aside while the keyboard is up. A tab's label, icon (`src/components/OutlineIcons.tsx`) and test id (`tab-home`, `tab-my-books`, `tab-digital-id`, `tab-profile`) are its `Tabs.Screen` options; a `tabBarBadge` shows as a red dot (`tab-my-books-dot`).
- **Pushed screens** (My Account, Change password, Successfully Borrowed, and the Book page sheet) are siblings of `(tabs)` in `app/(app)/`, so they cover the tab bar. Each has its back button at the top left, before the title (`src/navigation/PushedHeader.tsx`), and Android's back button does the same. `unstable_settings.initialRouteName = "(tabs)"` keeps the tabs under a pushed screen opened by a link.
- To switch tab from a pushed screen, use `router.dismissTo("/digital-id")` (or `{ pathname: "/my-books", params: { segment: "holds" } }`): it closes the pushed screens and selects the tab. Inside the tabs, `router.navigate("/profile")` is enough.
- **Circulation and standing data.** `CirculationProvider` (`src/circulation/CirculationContext.tsx`, mounted in `app/(app)/_layout.tsx` above the tabs and pushed screens) wraps `createCirculationStore` (`src/circulation/circulationStore.ts`) and holds the Member's Loans, Holds, Saved books, Good standing and Clearance, refreshed when a screen comes into focus and when the app returns to the foreground. `useCirculation()` gives the snapshot including `canBorrow` (the Loan Policy's loan limit is above zero, from `GET /members/me/loans`; undefined until loaded) and `attention` (`myBooksAttention` in `src/my-books/myBooksRules.ts`: a ready Hold, or a current Loan due tomorrow by the library's calendar or overdue). The My Books tab is labelled "Saved" when `canBorrow` is false, and has a dot when either part of `attention` is true. Nothing else earns a dot.

The `android/` folder is generated by `expo prebuild` and is not committed.

## Forgot password

No Figma frames, so it is built from the screens around it. "Forgot password?" under Continue on sign-in (where the login frame has it, testID `sign-in-forgot-password`) opens `app/forgot-password/`, carrying the email typed so far:

- `index.tsx`: the email, laid out like the sign-up email step. Send code calls `POST /members/password-reset`, which answers the same for any email.
- `verify.tsx`: the sign-up code entry, now the shared `src/components/CodeEntryScreen.tsx` (sign-up's `verify.tsx` uses it too), with "Didn’t get a code? Send a new code". A correct code is checked at `/check` before the next step.
- `new-password.tsx`: `src/password/NewPasswordForm.tsx`, the Change password frames (926:14226 to 926:14542) without Current Password: New Password, Confirm New Password, the requirements (at least 8 characters, both match), Cancel and Save. It ends on `src/password/PasswordUpdatedDialog.tsx` (success frame 928:14929), whose button goes back to sign-in. Nobody is signed in by a reset.
- `src/password/PasswordField.tsx` is the 48 pt field of those frames; Change password (below) reuses it, `NewPasswordForm` and `PasswordUpdatedDialog`.
- Deliberate differences from the Change password frames: no strength meter and no "Contains a letter and a number", because neither is a sign-up rule and the API does not enforce them; "Both passwords match" is listed in their place. Montserrat throughout (the frames mix in Inter and Metropolis).

## Change password

`app/(app)/change-password.tsx`, pushed from the Change password row of Profile. It is the Change password frames (Figma 926:14226 to 926:14542, success 928:14929) on `NewPasswordForm`: a Current Password field (`leadingFields`, testID `current-password`), New Password and Confirm New Password, the requirements (at least 8 characters, both match, "Different from your current password" as an `extraRequirements` entry), Cancel and Save changes (dimmed until Current Password is filled and every requirement is met). `PUT /members/me/password` runs through `useAuth().request`. A wrong current password (`403 current_password_incorrect`) shows the frame's red Current Password state with "Current password is incorrect."; the API counts it with failed sign-ins, so a block (`429`) shows under the form like any other failure. The change ends every other session of the account and keeps this one, so the success dialog's "Back to Profile" returns to Profile with the Member still signed in.

- Deliberate differences from the frames: no strength meter and no "Contains a letter and a number" (as in Forgot password), "Both passwords match" listed in their place, the dialog button says "Back to Profile", the screen is pushed over the tabs so the tab bar is hidden. Current Password uses the 12 pt label and 13 pt text of the other fields: the frames disagree (926:14226 draws it at 14 pt, 926:14476 and 926:14542 at 12 and 13), and two of three agree with the other fields.

## Home and catalog search

`app/(app)/(tabs)/home.tsx` is the Home tab (Figma "Home dashboard", node 1032:1994, laid out as the approved Tier 3 preview): the avatar and greeting ("Hi, <first name>", then "What’s on your mind"), which open the Profile tab, the bell at the right (see Notifications below), the search bar, and under it the search results. There is no menu, and Loans, Holds and the Digital ID have their own tabs. The shelves come with their ticket. `src/search/catalogSearchStore.ts` runs Search Mode behind `src/search/SearchMode.tsx` (stale answers dropped, browse mode, pagination, debounced suggestions and recent searches) through `useAuth().request`, and has five states: idle, loading, results, empty (neutral "No books found") and error ("Search is not working" with Try again). The pieces are in `src/home/`. Each result shows its available Copy count from the API.

## Profile and My Account

Both Profile frames of the design are built, cut down to what exists.

- **Profile** (`app/(app)/(tabs)/profile.tsx`, Figma node 572:1468, laid out as the approved Tier 3 preview) is a tab, and also opens from the avatar and greeting in the Home header (testID `home-profile`). It shows the Member avatar, name, email and Account Type (in the place of the design's ID number line), the rows **My account**, **Clearance** and **Change password** (`MenuRow` with an outline icon), and **Sign out, which lives only here**. **Settings** and **Help and policies** follow Change password (see Settings and Help below). The **Clearance** panel (`src/clearance/ClearancePanel.tsx`, data from `useCirculation(["clearance"])`, `GET /members/me/clearance`): the Fines row's white pill with the dollar sign (Figma 921:14028), a Cleared or Not cleared pill where the design has the chevron, and, when not cleared, the Loans still out and the unsettled Fines (with `formatPesos` amounts) inside the same card. A Member who is not in Good standing reads first, in a red note inside the card (`profile-good-standing`, `goodStandingNotice`), that they cannot borrow, place a Hold or renew, why, and what to do at the desk. It refetches whenever Profile comes into focus. The app holds no Clearance or Good standing rule.
- **My Account** (`app/(app)/my-account.tsx`, node 580:1742) is pushed from the My account row, with back at the top left (`PushedHeader`). It shows the avatar and read-only Full name, Email and Account Type fields, all from the `GET /members/me` profile the app already holds. Edit Photo, editing with Cancel and Save changes, Student ID and Google account are not built. Change password is a Profile row.
- `src/account/` holds the pieces they share (`BackButton`, `MenuRow`, `ReadOnlyField`), `src/components/Avatar.tsx` the round avatar (also on Home), `src/hooks/useGoBack.ts` the back action every pushed screen uses, and `memberFullName` in `@libras/shared` writes the name.
- Deliberate differences from the frames: the button says "Sign out", not "Log out"; the rows and buttons use the symmetric `spacing.screen` margin, not the frame's 30 and 26; fields use `colors.surface`, the fill of the app's text fields.

## Settings and Help and policies

Pushed screens in `app/(app)/`, built from `src/settings/SettingsParts.tsx` (`SectionLabel`, `SettingsGroup`, `SettingsRow`, `SettingsSwitchRow`, `SettingsNote`, `FactTable`) as the approved Tier 3 preview.

- `settings.tsx`: Push notifications first (`src/settings/PushNotifications.tsx`: four switches read with `GET /members/me/push-settings` and saved one by one with `PATCH`, moving at once and back with a toast if the save fails; a note with a way to the phone's settings when Android blocks LIBRAS notifications; the line that Loan notice emails are always sent), then Privacy and security (Clear search history: `recentSearches.clear()` on the one store of recent searches that Home's search mode also reads, `src/search/recent-searches-store.ts`, so Home shows none afterwards; a short toast, the row's count of recent searches on this phone; Sign out of all devices: `ConfirmDialog`, then `POST /members/me/sign-out-all` and a local `signOut()`, which returns to sign-in), Library (Library info), Account (Delete my account: `src/settings/DeleteAccount.tsx` reads the Clearance first; not cleared shows `notClearedNotice` with Close and See My Loans, or See Clearance when only Fines are left; cleared asks for the password in a `ConfirmDialog` of `tone="danger"`, then `POST /members/me/delete` and a local `signOut()`) and the version from `expo-constants`.
- `help.tsx`: `useLoanPolicy` (`GET /members/me/loan-policy`) and `loanPolicyHelp` (`src/settings/loanPolicyHelp.ts`) word the Member's own Loan Policy; an Account Type that cannot borrow is told so. Terms and Conditions and Privacy Policy both open `/terms`, which holds both texts. "Replay onboarding guide" (`help-replay-onboarding`) restarts the 4-stop spotlight tour on Home.
- `library-info.tsx`: static text from `src/settings/library-info.ts`. Every value is an example marked `toConfirm` until the library supplies the real ones; the screen says so.
- Flows: `settings.yaml`, `settings-push.yaml` and `help-policies.yaml`.

## Push notifications

`src/push/`. `push-device.ts` knows whether this build can get push notifications (`app.config.ts` sets `extra.pushEnabled` only with `google-services.json` and `EXPO_PROJECT_ID`; `LIBRAS_PUSH=off` forces it off) and gets the phone's Expo push token, asking Android's permission once. `usePushNotifications` (mounted in `app/(app)/_layout.tsx`) registers the phone with `PUT /members/me/push-device` on every start and opens the screen of a tapped push (`pushDestination` in `@libras/shared`: My Books on Holds or Loans, or `/announcement`). Sign-out hands the token back in `POST /auth/sign-out`, also when the session ended on its own. A build without push notifications skips all of it and never shows the permission dialog. The owner's Firebase and Expo setup: `docs/push-notifications.md`.

## Notifications

The notification inbox works on every build, with or without push notifications: it only talks to the API.

- **The bell** (`src/home/NotificationBell.tsx`, testID `home-bell`) sits at the right of the Home header. Its red badge (`home-bell-badge`) counts the unread Notifications (`unreadBadgeText` in `@libras/shared`: none at zero, "9+" above nine). The count is one store for the signed-in screens (`UnreadNotificationsProvider` in `src/notifications/UnreadNotifications.tsx`, mounted by `app/(app)/_layout.tsx`): `useUnreadNotifications` reads `GET /members/me/notifications/unread` whenever Home comes into view and whenever the app returns to the foreground while Home shows, and the Notifications screen reads it again on a pull and sets it from the answers of marking read. There is no polling.
- **The Notifications screen** (`app/(app)/notifications.tsx`, pushed): back at the top left and Mark all as read at the right (`PushedHeader`'s `action`, which moves under the title when large text leaves no room beside it), then the list (`src/notifications/NotificationRow.tsx`): the kind's icon in a ring, the title, how long ago (`notificationAge`), the line, and a blue dot while unread (`notification-unread`). Rows have the testID `notification-<kind>`. More pages load as the list reaches its end. Tapping a row marks it read (`POST .../:id/read`) and opens the screen its push notification opens (`notificationDestination`): My Books on Holds or Loans (`router.dismissTo`), or the Announcement (pushed, so back returns to the list). Mark all as read calls `POST .../read-all`. With no Notification, one line says what will show there (`notifications-empty`).
- Flow: `notifications.yaml` (with `scripts/create-notifications.js`), which also checks the empty inbox.

## The Book page

Tapping a search result opens `app/(app)/book/[id].tsx`: the Figma "Book detail" sheet (node 609:1066) over Home, shown as a transparent modal (`presentation: "transparentModal"` in `app/(app)/_layout.tsx`). `src/catalog/useBook.ts` fetches `GET /catalog/books/:id` and has four states: loading, loaded, missing (no such Book) and error (with Try again). `src/book/BookInfo.tsx` draws the call number, cover, title, authors, edition, availability pill, the figures (year published, number of Copies, Copies available) and the ISBN. The design's genre tag, page count and description have no catalog field, and Save comes with its ticket, so they are not drawn. A Visitor or Alumni sees a "cannot borrow" note (`canBorrow` from `@libras/shared`). The Book page uses IBM Plex Mono and Roboto Mono for the call number, as the design does, and Montserrat ExtraLight for the author.

## Holds

A Member who can borrow (`canBorrow`) sees a Hold action at the foot of the Book page when the Book has no available Copy (`src/holds/HoldAction.tsx`): "Place a Hold" calls `POST /holds`, and once placed the panel says "You have a Hold on this Book: waiting" with a way to the Holds segment of My Books. A Book with an available Copy has no Hold action, and a Visitor or Alumni sees only the cannot-borrow note. A refusal from the API (`hold_exists`, `copy_available`, `book_on_loan`, `overdue_loan`, `unsettled_fine`) is shown in the panel as the API words it. The Book page also reads the Member's Good standing (`useCirculation(["clearance"])`, `GET /members/me/clearance`): when not in it, the Hold panel (`hold-not-in-good-standing`) and Borrow (`borrow-not-in-good-standing`) both show the Profile's note in place of their button (`goodStandingNotice`).

The Holds segment of the My Books tab (`app/(app)/(tabs)/my-books.tsx`, `src/my-books/HoldsSegment.tsx`) lists the Member's Holds in two groups, Active (waiting, ready for pickup) and Past (borrowed, expired, cancelled), each with a status pill and the day it was placed in the library's time ("Placed Nov 11, 2026", `formatLibraryDate`), whatever the phone's time zone. A ready Hold has a green panel: "A Copy is set aside for you" and the end of the Pickup Window in the library's time (`formatLibraryDateTime` in `@libras/shared`, "Nov 14, 2026, 10:00 AM"). A ready Hold also has "Show my Digital ID", which opens the Digital ID tab. A waiting or ready Hold has "Cancel Hold", which asks once ("Leave the queue for this Book?", or for a ready Hold "Give up the Copy that is set aside for you?") before it calls `POST /holds/:id/cancel`. On the Book page a ready Hold's panel says until when the Copy is set aside and has "Show my Digital ID"; once the Librarian lends the Copy, the Digital ID screen gives way to Successfully Borrowed as for any Loan, and the Hold is listed under Past as Borrowed. "See my Holds" on the Book page opens the Holds segment. A ready Hold puts a dot on the My Books tab and on the Holds segment, and My Books opens on Holds while one is ready. There is no Figma frame for these: they use the Home and Book page tokens and panels.

## My Books

`app/(app)/(tabs)/my-books.tsx` is the My Books tab (approved Tier 3 preview): the title, then the segment control (`src/my-books/SegmentControl.tsx`, `my-books-loans` and `my-books-holds`, each with a dot when it needs the Member) over the Loans or Holds segment. Each time the tab comes into focus it fetches again and opens on Holds when a Hold is ready, otherwise on Loans (`myBooksStartSegment`), and keeps that segment until the Member picks another or leaves the tab. `/my-books?segment=loans` (or `holds`) opens it on that segment once. A Member who cannot borrow sees "Saved books" with a placeholder (`saved-placeholder`) and no segments, until the Saved books ticket fills it; that ticket also adds a Saved segment: one more entry in the `segments` list and one more branch in the screen. First-use empty states in Loans, Holds, and Saved (`src/my-books/EmptyState.tsx`) include a 5-part layout with a how-it-works hint card above the primary action.

## Onboarding tour

`src/onboarding/OnboardingTourContext.tsx` and `src/onboarding/SpotlightTourOverlay.tsx` show a 4-stop spotlight tour after sign-up, persisted per Member (`onboarding-completed:v1:<memberId>` in `AsyncStorage`). Copy adapts for Members whose loan limit is 0.

The stops and what each one rings:
- the Home search bar itself, not its padded row;
- the first Home shelf: its heading and its row of covers;
- the My Books tab, with the pill drawn inside the floating tab bar (`targetPad` in `tourController.ts`);
- the Digital ID tab, drawn the same way.

A screen marks a target with `useOnboardingTourTarget(id)` on the `View` the ring should follow. `tourGeometry.ts` turns the measured target into the hole: grown by the step's pad, then kept inside the screen. A row of covers that runs off the right edge is brought in to the same margin as its left side.

The dim is not an SVG mask. It is four screen-sized slabs plus four corner pieces, moved and scaled on the native driver (`scrimPieces`), so the hole glides between targets without any work on the JS thread. The Heron Gold ring fades out while the hole moves and fades back in at the new target. With reduced motion, both jump.

The overlay measures a target until two readings a frame apart agree. While the tour is up it measures again every 300 ms, so the ring follows a target that moves, for example when the shelves load or the window changes size.

Screens read the tour's stable controls (`useOnboardingTourControls`), so a step change re-renders only the overlay.

## Digital ID

`app/(app)/(tabs)/digital-id.tsx` is the Digital ID tab (Figma 617:3265, laid out as the approved Tier 3 preview): the barcode and its code, "New code in m:ss", the Member's name and Account Type, and a note that the screen is kept bright. Its content is mounted only while the tab is in focus, so the code is fetched, the screen lit (`src/digital-id/useBrightScreen.ts`: `expo-keep-awake` and `expo-brightness`, this app's window only, no permission) and the desk watched for a new Loan (which opens Successfully Borrowed over it) only then. Leaving the tab, opening a screen over it, or the app going to the background gives the phone its brightness and screen timeout back. Both are native modules: a full APK build is needed after adding them.

## Loans

A Member who can borrow sees Borrow at the desk at the foot of the Book page when the Book has an available Copy (`src/loans/BorrowAction.tsx`, Figma 609:1066). It records nothing: it opens the Borrow sheet over the Book (`src/loans/BorrowSheet.tsx`), with two steps, "Take it from the shelf" and the Book's call number (`src/book/CallNumber.tsx`), then "Show this code to the librarian" and the live Digital ID (`src/digital-id/DigitalIdTicket.tsx`, the same card as the Digital ID tab), at full brightness while it is open. "Show only the code" closes the sheet and the Book page and opens the tab, where the code stays on its own. A Member at their loan limit is told so instead, and a Member who is not in Good standing reads the red `StandingNotice` (`src/standing/StandingNotice.tsx`), which also shows on Home, in place of Place a Hold and on the Digital ID tab, with a way to the Loans or to Clearance. While the Borrow sheet is open or the Digital ID tab is in focus, `useNewLoan` (`src/circulation/CirculationContext.tsx`) asks the API for the Member's Loans every 2.5 s; the first current Loan that was not there when the screen opened is the one the Librarian has just confirmed, and the screen gives way to `app/(app)/borrowed.tsx`, "Successfully Borrowed" (Figma 617:3485): the Book, the checkout and due dates, the days left and the Member's Loans against their limit, with Home and View My Books, and "Please return it by <day> to avoid a fine."

The Loans segment of the My Books tab (`src/my-books/LoansSegment.tsx`, the former My Loans screen), which Members see as "Borrow", lists "Borrowed now - N of M allowed" (each Loan with "Borrowed on" and "Return by", a "Borrowed" pill, and for an overdue one a red "Overdue" pill, "Was due" in red, "Fine so far: PHP 15 (3 days late)" in red from the Loan's `fine` (the API computes it; the app never does) and a notice at the top) and "Returned" (Loans the Librarian has recorded as returned: "Borrowed on", "Returned on" and a muted "Returned" pill, the latest return first). When nothing is out but some Loans are past, a "Nothing borrowed right now" panel sits above them. A return needs no action in the app: the Loan moves from "Borrowed now" to "Returned" the next time the tab loads. A Loan due tomorrow or overdue puts a dot on the My Books tab and on the Loans segment. There is no Figma frame for the Loans list: it uses the Home, Book page and Holds tokens.

**Renewals.** Each current Loan row (`src/loans/LoanRow.tsx`) shows what the API's `renewal` says: a Renew button when the Loan can be renewed, or in its place the reason it cannot (`RENEWAL_REASONS` in `@libras/shared`: overdue, already renewed, another Member waiting, another Loan overdue, an unsettled Fine). Renew asks once more inline, in the style of Cancel Hold, with the new due date the API gave and, when this Renewal uses up the renewal limit, that it cannot be renewed again. After the Renewal the list reloads: the row has the new "Return by" date and a "Renewed" pill. When the API refuses (something changed since the list loaded), the row shows the API's message and the list reloads, so the fresh reason replaces the button. The app holds no Renewal rules of its own. Dates are days of the library's calendar (`formatLibraryDate` in `@libras/shared`), whatever the phone's time zone, and overdue is the API's word, not the phone's clock.

## One-time setup (Windows, user space)

- Node 24, Android Studio (for its JDK and the emulator) and an AVD (`Medium_Phone` by default; override with `LIBRAS_AVD`). `npm run e2e` stops at once, listing the AVDs it found, when `LIBRAS_AVD` names none of them. `Medium_Phone` is the AVD the flows are known to pass on.
- Android SDK packages: `platforms;android-37.0`, `build-tools;37.0.0`, `ndk;27.1.12297006` and the command-line tools (`cmdline-tools;latest`). Install them with `sdkmanager`.
- Maestro, the end-to-end runner, unzipped to `~/tools/maestro` (or point `MAESTRO_HOME` at it): https://github.com/mobile-dev-inc/maestro/releases/latest/download/maestro.zip

`scripts/env.mjs` finds `JAVA_HOME` (Android Studio's `jbr`), `ANDROID_HOME`, Maestro and `adb` on its own. Set `JAVA_HOME`, `ANDROID_HOME` or `MAESTRO_HOME` to override.

## Run the app

From the repo root:

```bash
npm run dev                                  # local Supabase and the API on :3000
npm run build:apk -w @libras/mobile          # release APK -> apps/mobile/build/libras.apk
adb install -r apps/mobile/build/libras.apk  # onto a running emulator or a device
```

The app is a release build with its JavaScript bundled in, so there is no live reload: rebuild the APK after a change. Expo Go is not used (see Expo limitations below).

After one full build, a change to JavaScript only needs Gradle again, without `expo prebuild --clean` (which throws the native build away): from `apps/mobile/android` run `gradlew.bat assembleRelease -I ../scripts/short-native-build.init.gradle --no-daemon` with `JAVA_HOME`, `ANDROID_HOME`, `LIBRAS_NATIVE_BUILD_DIR=C:/lb` and `LIBRAS_CMAKE_VERSION=3.31.6` set (see `scripts/build-apk.mjs`), and `EXPO_PUBLIC_E2E=1` for an end-to-end test APK (see below), then copy `android/app/build/outputs/apk/release/app-release.apk` to `build/libras.apk`. That took about 2.5 minutes instead of 27. A reinstall of `node_modules` makes Gradle redo the native part once.

`EXPO_PUBLIC_API_URL` is baked in at build time. A build whose URL starts with `http://` (or is unset) allows cleartext traffic; an `https://` build does not. For a phone on the same network, set it to `http://<your-computer-LAN-ip>:3000` and rebuild.

`npm run build:apk` makes an end-to-end test APK: against an `http://` API (or none set) it builds with `EXPO_PUBLIC_E2E=1`, which turns on the test sign-in link `libras://e2e-sign-in?email=...&password=...` (`app/e2e-sign-in.tsx`). Set `EXPO_PUBLIC_E2E=0` to leave the link out. The bundler inlines `process.env.EXPO_PUBLIC_E2E`, so the APK carries the value it was built with, and the link works only when that value is `1` and `EXPO_PUBLIC_API_URL` starts with `http://` (`src/auth/e2eSignIn.ts`); otherwise the navigation guard keeps the route off the stack and a link to it goes nowhere. It signs in only while signed out, never logs the password, and once signed in the route is replaced by Home. `npm run build:apk` refuses `EXPO_PUBLIC_E2E=1` with an `https://` API.

To build against the hosted API on Render, run `npm run build:apk:hosted -w @libras/mobile`. It takes `EXPO_PUBLIC_API_URL` from its first argument, the environment or `.env.hosted` (written by `npm run setup:hosted`), refuses anything that is not `https://`, and asks the API for `/health` before the long build starts (a sleeping free Render service takes about a minute to answer). It reads only that value and `EXPO_PROJECT_ID` (push notifications, see above) from `.env.hosted`. It never builds in the end-to-end test sign-in link: it stops when `EXPO_PUBLIC_E2E` is set to anything but `0`, and builds with `EXPO_PUBLIC_E2E=0`, which also wins over any `.env` file Expo would read. The build is about 25 minutes, so it is not run casually. See the Deployment section of the root README.

`LIBRAS_ABIS` (default `arm64-v8a,x86,x86_64`) sets the CPU architectures in the APK. Use `x86_64` alone for a faster emulator-only build. `npm run e2e` stops before installing an APK that has none of the device's architectures.

## Releases (GitHub Releases)

Members download the app from GitHub Releases (ADR 0014). The newest APK is always at:

https://github.com/necesario0/LIBRAS/releases/latest/download/libras.apk

Use that link for QR codes: it follows each new release.

To cut a release, merge the release PR (ADR 0015). The Release PR workflow (`.github/workflows/release-please.yml`) keeps one open on `main`, titled like "chore(main): release 1.2.0": every push to `main` updates its version and its `CHANGELOG.md` entry from the commit messages since the last release (`feat` moves the minor version, `fix` the patch version; commits that touch only `apps/api`, `apps/web`, `supabase` or `benchmarks` do not count). Merging it tags the merge commit and creates the GitHub Release as a draft, and the same workflow runs the APK build below, which publishes the release once `libras.apk` is attached. Without the `RELEASE_PLEASE_TOKEN` secret (see the workflow's header), the workflow token opens the PR, which needs "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General, and the release PR then shows no CI checks: merge it with the admin bypass.

A tag pushed by hand still releases, for a rebuild or an exception:

```bash
git tag v1.2.0
git push origin v1.2.0
```

Either way, `.github/workflows/release-apk.yml` builds the hosted APK with `npm run build:apk:hosted` on an Ubuntu runner (about 20 minutes) and attaches `libras.apk` and `libras.apk.sha256` to the `v1.2.0` GitHub Release, which it creates or updates and marks latest. The release notes give the version, the commit, the API host, the signing key and the CPU architectures. The tag must be `vMAJOR.MINOR.PATCH`: `v1.2.0` becomes versionName `1.2.0` and versionCode 1002000 (`config/release.ts`), so every release installs over the one before. To rebuild a release, delete the tag and push it again, or re-run the workflow run.

To try the build without publishing, open Actions > Release APK > Run workflow. It builds the same APK (version 0.1.0) and keeps it as the run's `libras-apk` artifact for 30 days.

The workflow never runs on pull requests. It reads these repository settings (Settings > Secrets and variables > Actions):

| Name | Kind | Needed | What |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | variable | yes | The hosted API, `https://` only. Falls back to the existing `HOSTED_API_URL` variable |
| `EXPO_PROJECT_ID` | variable | for push | The Expo project id (docs/push-notifications.md) |
| `GOOGLE_SERVICES_JSON_BASE64` | secret | for push | `apps/mobile/google-services.json`, base64. Push is built in only with both |
| `ANDROID_KEYSTORE_BASE64` | secret | for release signing | The release keystore, base64 |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | secrets | for release signing | Its password, key alias and key password |
| `LIBRAS_ABIS` | variable | no | CPU architectures, default `arm64-v8a,x86_64` |

With none of the four keystore secrets, the APK is signed with the Expo template's debug key and its release notes say so. With some but not all of them the run fails. With all four, `app.config.ts` adds a `release` signing config to the generated `android/app/build.gradle` that reads the keystore path and passwords from the environment (`signReleaseWithKeystore` in `config/release.ts`), and the workflow checks with `apksigner` that the APK is not debug-signed. The same variables (`ANDROID_KEYSTORE_PATH` instead of the base64 one) sign a local `npm run build:apk:hosted`. Android installs an update only when it is signed with the same key, so switching from the debug key to the release key means uninstalling the old app once. A keystore made by `keytool` is PKCS12, whose key password is the keystore password: set `ANDROID_KEY_PASSWORD` to the same value, or Gradle fails at `packageRelease` with "Given final block not properly padded". Keep the keystore and its passwords outside the repository. If the keystore is lost, no APK can update the installed app again.

### Update notice

`src/update/`. A release build asks the API's public `GET /app/version` which versions it supports, when the app starts and each time it comes back to the foreground, at most once every 15 minutes after an answer. It compares its own version with them number by number (`updateNotice` in `@libras/shared`, so 1.10.0 is newer than 1.9.0):

- Older than `minSupportedVersion`: only the "Update LIBRAS to keep using it" screen shows, signed in or not, and its Update button opens `downloadUrl` in the phone's browser.
- Older than `latestVersion`: a card over the top of every screen says "A new version of LIBRAS is ready", with the same Update button and a cross that hides it until a newer version is out (the dismissed version is kept in AsyncStorage under `libras.update-dismissed`).

The check fails open: no connection, a 5 second timeout, an error or an answer the app does not understand shows nothing and changes nothing. Only a build with a version of its own checks (`app.config.ts` sets `extra.checkForUpdates` when `LIBRAS_VERSION_NAME` is set, as the release workflow does); a local or end-to-end test build is 0.1.0 and never asks. It needs no permission: Android's browser downloads the APK and the Member installs it as before.

`GET /app/version` reads the newest version from where GitHub redirects the latest-release download link (`releases/download/vMAJOR.MINOR.PATCH/libras.apk`), checks that release has `libras.apk`, and caches the result for 10 minutes. A new release reaches phones within about 10 minutes with no Render step, though the API still needs one deploy to get this change. Set `APP_LATEST_VERSION` on Render to override GitHub (for example to hold back a bad release), `APP_LATEST_VERSION_FROM_GITHUB=off` to turn the GitHub lookup off, or `APP_MIN_SUPPORTED_VERSION` to stop older apps (`docs/deployment.md`). Render reads environment variables at start, so changing one there needs a redeploy or restart.

The default ABIs are `arm64-v8a`, every 64-bit Android phone, and `x86_64`, the Android emulator from API 30. Each ABI is about 20 MB of native code (arm64-v8a is 21.6 MB of the 57 MB APK), so the 32-bit `armeabi-v7a` and `x86` are left out. Set `LIBRAS_ABIS` to add them for older 32-bit phones or the API 26 emulator image.

## End-to-end test

`npm run e2e` runs every flow directly in `.maestro/`: 35 of them. Steps several flows share are in `.maestro/subflows/` (flows that sign in on the way to their screen use `fast-sign-in.yaml`, which opens `libras://e2e-sign-in` instead of typing (1.1 to 2.6 s per sign-in, median 1.9 s over 37 sign-ins, against about 26 s through the form), so the APK must be an end-to-end test build from `npm run build:apk`; only `sign-in.yaml` and `change-password.yaml` type into the form, through `sign-in.yaml`, which checks each field after typing and erases and retypes it only when it does not read back exactly, since the emulator sometimes doubles the first character), and the scripts that make their data through the end-to-end API are in `.maestro/scripts/` (for example `create-member.js`). Each flow starts with a comment that says what it checks, and has Maestro `tags:` naming its area: `smoke`, `auth`, `home`, `search`, `book`, `loans`, `holds`, `saved`, `offline`, `profile`, `settings` or `notifications`. Flows start from `launchApp: clearState: true`, so they do not sign out at the end; `sign-in.yaml` and `settings.yaml` test signing out. The sign-in link skips the onboarding tour unless it carries `tour=1` (`onboarding-tour.yaml` does). The two flows that sign a new Member in through the form skip it with `subflows/skip-tour.yaml`.

- **Start, sign-up and sign-in:** `smoke.yaml` (the `libras://status` screen shows the health result); `sign-up-umak-student.yaml` (a UMAK address, the college list, the emailed code) and `sign-up-visitor.yaml` (any address, the required contact number), through the real screens, the verification code read from the emails the end-to-end API captured (see `apps/api/README.md`). The other Account Types share those screens: their request bodies are tested in `test/sign-up-request.test.ts`, their rules (A and K student numbers, the UMAK address for Faculty and NTP / Employee, the Alumni graduation year) in `@libras/shared` and `apps/api/test/member-sign-up*.test.ts`; `sign-in.yaml` (stay signed in across a restart, sign out, protected screens unreachable, wrong credentials, Forgot password, unverified account).
- **Home:** `home-shelves.yaml`, `home-shelves-visitor.yaml`, `home-announcement.yaml` (no Announcement, a poster that fails to load, a Book link and a web link, switched through the end-to-end API and read again by pulling Home down), `home-announcement-carousel.yaml` (two running Announcements and one ended: their order, the "Past" badge, the dots following a swipe, and each slide opening its own Announcement) and `home-refresh.yaml` (pull-to-refresh: Good standing, the bell's badge and the My Books dot).
- **Search:** `search.yaml`, `search-mode.yaml` (the 10-search cap and de-duplication of recent searches are unit-tested in `test/recent-searches.test.ts` and `test/search-history.test.ts`), `search-sort.yaml`, `search-filters.yaml` and `search-browse.yaml` (browsing by filters alone, and Load more).
- **The Book page:** `book.yaml`, `book-texts.yaml` and `book-discovery.yaml` (copy the call number and ISBN, citations, other editions, author and Subject links, the queue line, the current-Loan notice).
- **Circulation:** `loans.yaml`, `in-library-loans.yaml`, `desk-session.yaml` (several Loans in one Desk session, Add to calendar), `returns.yaml`, `returned-history.yaml`, `holds.yaml`, `hold-ready.yaml` and `hold-expired.yaml`.
- **My Books and offline:** `saved-books.yaml` and `offline-cache.yaml` (airplane mode: kept My Books lists and Book pages with the Offline strip, and an offline cold start).
- **Digital ID, Profile and Settings:** `digital-id.yaml`, `profile.yaml`, `change-password.yaml`, `settings.yaml`, `settings-push.yaml`, `help-policies.yaml` and `delete-account.yaml`.
- **Notifications:** `notifications.yaml` (the empty inbox first, then three Notifications).

The end-to-end API raises the sign-in and Forgot password limits so repeated runs from one address are not blocked.

```bash
npm run db:start
npm run build:apk -w @libras/mobile
npm run e2e -w @libras/mobile
npm run e2e -w @libras/mobile -- sign-in smoke   # only these flows
npm run e2e -w @libras/mobile -- --tag home      # only the flows tagged home (repeat --tag for more)
```

`npm run e2e` starts the end-to-end API (the one that captures emails; it refuses to run if another API already holds port 3000), starts the emulator if no device is connected, installs `build/libras.apk` and runs the flows in one `maestro test` call (`--tag` becomes `--include-tags`). It stops what it started. The emulator resumes from its Quick Boot snapshot; set `LIBRAS_COLD_BOOT=1` to boot it from scratch (`-no-snapshot`), for example when the snapshot went bad. It also runs `adb reverse` for the API port (`PORT`, default 3000) and for `tcp:54321`: the local API gives Announcement images at the local Supabase address (`http://127.0.0.1:54321`), which the device can only reach through that forward, and an APK built with `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000` reaches the API the same way on the emulator and on a USB phone. Run the same commands when you try the app against a local API by hand. The flows run at the default text size: `npm run e2e` sets the device's font scale to 1.0 for the run and puts the device's own setting back afterwards, since at a larger size a tap into a long field lands mid-text and `eraseText` leaves part of it. Check larger text sizes by eye. It is not part of `npm test` because it needs an emulator.

The emulator runs without a window (`-no-window`) unless `LIBRAS_EMULATOR_WINDOW=1` is set: the window brings the host clipboard, and on the API 26 image a copy in `book-discovery.yaml` could crash the clipboard service (`DeadSystemException`) and fail the flows after it. With the window shown, turn off clipboard sharing in the emulator's settings. For the run, `npm run e2e` also sets the three animation scales to 0 and puts them back afterwards.

### Run time

Measured on 2026-12-01 on the `Medium_Phone` AVD (API 26, x86, 16 GB Windows laptop), after `npm run db:reset`, with an end-to-end test APK and a Quick Boot snapshot: all 34 flows in **about 47.5 minutes** wall clock (46m50s in the flows, the rest booting and installing), down from about 112 minutes before the fast sign-in link and the trimmed flows. The slowest are `sign-in` (3m20), `loans` (2m46), `change-password` (2m39), `offline-cache` (2m23), `search-filters` (2m17) and `hold-ready` (2m12). On API 26, Maestro spends about 2.6 s on every tap (its view-hierarchy dump), whatever the flow does, so most of what is left is the number of taps.

Use `--tag` while working on one area (the four `home` flows take about 2 minutes together) and run the whole suite before a pull request.

### Recommended AVD

For a faster run, create an API 34 or 35 AVD with an x86_64 Google APIs image (Android Studio > Device Manager > Create device > Pixel 7 or Medium Phone > the API 34 or 35 "Google APIs" x86_64 image, or `sdkmanager "system-images;android-35;google_apis;x86_64"` then `avdmanager create avd -n Pixel_API_35 -k "system-images;android-35;google_apis;x86_64" -d pixel_7`), build the APK for it (`LIBRAS_ABIS=x86_64 npm run build:apk -w @libras/mobile`) and run with `LIBRAS_AVD=Pixel_API_35`. A newer image should cut the per-tap cost, but that is not measured yet: the times above are from API 26, the AVD the flows are known to pass on, so run the whole suite once and update this section after switching.

Checks that need no emulator: `npm run typecheck` and `npm run lint` from the repo root.

## Expo limitations that affect Tier 1

- **Builds.** Builds are local (`expo prebuild` plus Gradle); no EAS account is needed. The first build downloads Gradle and takes about 10 minutes, later ones less. React Native 0.88 needs compileSdk 37, build-tools 37.0.0 and NDK 27.1. A local release APK is signed with the Expo template's debug keystore unless the release signing variables are set (see Releases). There is no live reload against a release APK (rebuild instead); a development client (`expo-dev-client`) would be needed for that. On Windows a long repository path breaks the native CMake step, which is why `build-apk.mjs` sends CMake's output to the short folder `C:/lb` (on Linux and macOS it does not).
- **Cleartext HTTP.** Android blocks `http://` by default. `app.config.ts` allows it only when `EXPO_PUBLIC_API_URL` is `http://` or unset (local use). A build against the HTTPS API on Render needs no exception.
- **Camera.** Tier 1 scanning runs on the Librarian phone scanner web page in the phone's browser, so the app needs no camera. If the app ever needs one, `expo-camera` supports barcode scanning, but camera behaviour cannot be automated on the emulator: it needs a manual check on a real device.
- **Barcode rendering.** Expo ships no 1D barcode renderer. The Digital ID is encoded as Code 128 subset C by `encodeCode128C` in `@libras/shared` and drawn with `react-native-svg` by `src/digital-id/Barcode.tsx`, each module a whole number of physical pixels.
- **Native modules.** Anything beyond the Expo SDK (a library with its own native code) is compiled into the APK by prebuild's autolinking, so it works, but a JS-only change is not enough: rebuild the APK.
- **Secure storage and push.** `expo-secure-store` works in the APK for the signed-in session. Push notifications are out of scope for Tier 1.
- **Shared code.** `@libras/shared` is imported as TypeScript source and bundled by Metro. Its relative imports end in `.ts`, which Metro and `tsc` here both accept.
