# FamilyHub — native iOS app (iPhone + iPad)

Native SwiftUI client for family-hub. The care log, hospital stays and staff summary exist only
here so far; bills, pickups, check-in, photos and weather exist only on the web. The pillbox
("Taken today") is on the parent's Today and on Medications.
Talks to the same FastAPI backend over Tailscale (`https://atlas.tail8d54ec.ts.net`),
using the same session-cookie login. Light appearance only.

## Layout

- `project.yml` — [XcodeGen](https://github.com/yonaskolb/XcodeGen) spec; regenerate the
  project with `xcodegen generate` after adding/removing files
- `FamilyHub/Api` — `APIClient` (cookie session, 401 → keychain re-login, no-trailing-slash
  and HTML-fallthrough guards), Codable models, keychain wrapper
- `FamilyHub/App` — app entry, session state, role-based shell. iPhone: five tabs (Today, Care,
  Medications, Lists, More; parents get Today, Medications, Lists, Blood Pressure, Contacts). iPad: sidebar
  with every screen, grouped Care / Plans / People / Admin. Sign out lives at the end of More (or the
  sidebar) with a confirmation, and is hidden for parents. Text size is a menu (parents: Standard or
  Large only); `RootView` holds navigation and people state above the size rebuild so changing size
  keeps your place. `Navigator` lets Today's cards jump to a screen; `PeopleStore` holds the Dad/Mom
  choice for all screens and remembers it
- `FamilyHub/Screens` — one view per screen, mirroring the web behavior
- `FamilyHub/Components` — the "liquid metal" materials (`Materials.swift`: platinum ground,
  glass cards, chrome controls, metal action fills, field style) and shared controls
  (`Controls.swift`: BigButton variants, SegControl, BigStepper, CheckSquare, Card with optional
  tint, Well, Chip, FilterChip, PDFShareButton, and `formSheetGuard` — Cancel asks before discarding,
  swipe-down blocked while there are changes, big Save at the bottom). `FlowLayout` (in `Columns.swift`)
  wraps chip rows
- `FamilyHub/Lib/Drafts.swift` — unsaved wound-entry and care-note text, per account, cleared on save,
  discard and sign-out. `ErrorCopy` (in `APIClient.swift`) turns failures into plain words
- `FamilyHub/Fonts` — Sora (headings) and Atkinson Hyperlegible (text), registered via
  `UIAppFonts` in `project.yml`; OFL licences alongside
- `FamilyHub/Lib` — design tokens (`Theme.swift`, mirrors `frontend/tailwind.config.ts`) and
  datetime formatting (`Format.swift` — appointment times are naive strings shown verbatim;
  server stamps in the care log and summary are converted from UTC)
- `FamilyHub/Screens/CareLogView.swift`, `SummaryView.swift` — care log (updates, questions, falls,
  discharge items, hospital stays) and the one-page summary for staff with PDF export
- `FamilyHubTests` / `FamilyHubUITests` — unit tests, plus two UI flows that are skipped unless
  credentials are passed in the environment (never committed): the to-do flow
  (`TEST_RUNNER_FH_AUTO_USER`/`_PASS`) and the care flow, which only runs against a throwaway local
  server (`TEST_RUNNER_FH_TEST_SERVER`)
- `docs/api-contract.md` — the audited REST contract this app consumes

## Build & test (works on Intel Macs, Xcode 16.4)

```sh
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
xcodegen generate          # only after file add/remove
xcodebuild -project FamilyHub.xcodeproj -scheme FamilyHub \
  -destination 'platform=iOS Simulator,name=iPhone 16' build
xcodebuild ... test        # unit + UI tests (UI test hits the live server)
```

Debug-only simulator hooks (not compiled into Release): env vars `FH_AUTO_USER` /
`FH_AUTO_PASS` sign in automatically, `FH_AUTO_TAB` jumps to a screen
(`xcrun simctl launch` passes them with the `SIMCTL_CHILD_` prefix).

## TestFlight

Bundle ID `com.blanke.homeboard`, display name "FamilyHub", deployment target iOS 17,
light appearance only.

```sh
ios/scripts/testflight.sh              # xcodegen -> archive -> upload
ios/scripts/testflight.sh --no-upload  # archive + export an .ipa without uploading
```

Needs the release Xcode (not the beta) signed in to the Apple developer account
(Xcode > Settings > Accounts) and `xcodegen`. The build number is a timestamp
(`CURRENT_PROJECT_VERSION=YYYYMMDDHHMM`), so every upload is accepted. Bump
`MARKETING_VERSION` in `project.yml` for a new version.

**TestFlight builds expire 90 days after upload** — re-run the script to renew.
After upload, check App Store Connect > TestFlight that the build is on the internal
testers group (no App Review; the server is Tailscale-only so reviewers could never
reach it). Each device needs the Tailscale app on the tailnet plus TestFlight.

On GitHub (`mblanke/Family-Care`) two workflows do the same without a signed-in Mac:

- `.github/workflows/ios-build.yml` runs on pull requests touching `ios/`: XcodeGen, a simulator
  build, the unit tests, and a Login screenshot as an artifact.
- `.github/workflows/testflight.yml` runs on every push to `main` touching `ios/` (or by manual
  dispatch): archives with the App Store Connect API key in the repo secrets and uploads. The
  build number is the workflow run number.
