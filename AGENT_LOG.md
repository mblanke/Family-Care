# Agent log

Handoff notes between machines (Windows, Mac, Atlas). Newest entry first. No secrets.

## 2026-11-23 09:19 EST — Mac (guapo) — iOS 1.3 build with the iPad layout UPLOADED to TestFlight

- `bash ios/scripts/testflight.sh` from `claude/wound-log-on-live` @ `1374ee4`: "Upload succeeded", version 1.3
  build `202611230912`. It supersedes `202611210910` and adds the iPad two-column landscape layout (`family-hub#130`).
- Apple was still processing it when this was written; not seen in the TestFlight app, nothing checked on a real iPad.
- Tree clean, branch still not pushed anywhere (see the privacy note in the 2026-11-20 entries).
- Next: user tries it on the iPad in landscape; the not-checked list in the entry below still stands.

## 2026-11-21 09:30 EST — Mac (guapo) — iPad two-column layout in landscape (NOT in the uploaded 1.3 build)

- Commits `2219060` and the one after it on `claude/wound-log-on-live` (Kanzo `family-hub#130`). New `ios/FamilyHub/Components/Columns.swift`:
  `Columns`, `SplitColumns`, `CardGrid` over one custom `ColumnsLayout`; `AppShellView` measures the iPad content
  column and sets `fhWide` (wider than tall, and width / font factor >= 760).
- Two columns on Today, Wound log, Blood pressure, Meds, Summary, Care, Schedule, Contacts, To-do, Grocery.
  Portrait, iPhone and the Large size stay one column in the old order. Birthdays, Accounts, Month unchanged.
- Checked on the iPad Pro 11-inch simulator against a local test backend: landscape at Standard and Compact,
  Large falls back to one column, rotating keeps typed state. iPhone 17 still one column. 45 unit tests pass.
- `verifier` agent: PASS; its two findings fixed in the follow-up commit (empty contacts grid left a double gap;
  width is now measured behind the keyboard so typing cannot flip the layout).
- Not checked: iPad mini and 13-inch, a parent account on iPad, a real device, the on-screen keyboard case
  (the simulator would not show it), VoiceOver order in two columns.
- Known and left: in iPad portrait with the sidebar open, the BP range control truncates its labels (it did before).
- This is after TestFlight build `202611210910`; it needs a new upload to reach the iPad.

## 2026-11-21 09:12 EST — Mac (guapo) — iOS 1.3 UPLOADED to TestFlight

- `bash ios/scripts/testflight.sh` from `claude/wound-log-on-live` @ `a98c0ea`: archive and export succeeded,
  "Upload succeeded", version 1.3 build `202611210910`. Apple was still processing it when this was written;
  not yet seen in the TestFlight app, and nothing in it has been checked on a real device.
- The earlier failures were because Xcode had no Apple account registered at all (empty account list), not an
  expired session. Fixed by the user signing in under Xcode > Settings > Accounts.
- Next: iPad landscape layout (user asked for a better horizontal view).

## 2026-11-20 15:45 EST — Mac (guapo) — wound-log branch DEPLOYED to Atlas; TestFlight 1.3 archived, upload blocked

- **Atlas** now runs `claude/wound-log-on-live` @ `121184a` (source via `git archive`, `.env` and backups kept).
  Before: on-host source verified byte-identical to `a549d58`; DB dumped to
  `/opt/stacks/family-hub/backup-pre-wound-20261120-153444.sql`; images tagged
  `family-hub-{api,mcp}:pre-wound-20261120-153444`; old source at `~/family-hub-src-pre-wound-20261120-153444.tgz`
  (home folder: `/opt/stacks` is not writable without sudo).
- Migrations rehearsed on a throwaway `postgres:16` loaded with that dump (upgrade, downgrade to `c9d0e1f2a3b4`,
  upgrade): clean. `alembic check` there reports one drift that predates this work (`medications.slots` nullable).
- Result: api + mcp up, 0 restarts; `alembic current` = `e1f2a3b4c5d6`; `/healthz` 200 locally and on
  `family.guapo613.beer`; wound endpoints answer 401 JSON; rows unchanged (6 users, 2 people, 13 medications);
  admin/family accounts now `compact`, parents `normal`; `family-hub_woundphotos` volume created and writable.
- `.env` on Atlas: `APP_DISPLAY_NAME="Family Hub"` (backup `.env.bak.20261120-153444`). The old value was unquoted,
  which is why `. ./.env` fails in a shell there.
- Not checked: a logged-in walk through the live web UI.
- **Rollback**: `docker tag family-hub-api:pre-wound-20261120-153444 family-hub-api:latest` (same for mcp), restore the
  `.tgz`, restore the dump (or `alembic downgrade c9d0e1f2a3b4` with the new image before swapping back).
- **TestFlight 1.3**: version bumped (`951488e`); `bash ios/scripts/testflight.sh` archived build `202611201537`
  (`ios/build/FamilyHub.xcarchive`) but the upload failed: "exportArchive Failed to Use Accounts — App Store
  Connect access for GWB7DQCGVD is required". Xcode's Apple account session needs signing in again
  (Xcode > Settings > Accounts), then re-run the script. Note the script is not executable; call it with `bash`.
- `family-hub-update.timer` is still disabled; the branch is still not pushed anywhere.

## 2026-11-20 15:10 EST — Mac (guapo) — wound log, Compact size, Family Hub name + icon (branch `claude/wound-log-on-live`)

Branch `claude/wound-log-on-live`, cut from `claude/testflight-update-features-d7150d` @ `a549d58`. **Not deployed, not
pushed, no TestFlight build.** Kanzo `family-hub#125`.

- **Wound log** (backend + web + iOS): `wounds`, `wound_entries`, `wound_photos`; routes under `/api/wounds`; photos
  on a new `woundphotos` volume, validated by magic bytes, served only behind auth, never sent to a model. Entries
  are append-only. Web: "Wound Log" tab (admin/family write, parent reads own). iOS: More → Wound log (admin/family).
  Reports: HTML print page and iOS PDF.
- **Exception to the clinical boundary** (recorded in the overview doc): ticking a warning sign shows fixed
  "report to the wound-care team today" / "emergency care now" wording with the person's contacts. Wording lives
  in `backend/app/services/wound_signs.py`; it never reacts to measurements or photos.
- **Size setting**: `font_scale` gains `compact`, default for admin/family (migration moves existing ones);
  parents stay on the 22px / 64px layout. iOS auto-enlarges for system accessibility text sizes. On iOS a size
  change sets `FH.minTouch` and rebuilds the tree (`.id(scale)` in `RootView`); the many other fixed sizes in the
  liquid-metal components (chips 48/52, steppers 68/80, check squares 72) were **not** scaled.
- **Name / icon**: display name "Family Hub" (web, iOS, push); new family-illustration icon in every size. Bundle id
  unchanged. Atlas `.env` may still set `APP_DISPLAY_NAME=Home Board` — that overrides the header text.
- **Profile**: nothing new needed; the DOB edit already exists (iOS: More → Summary for staff). Button relabelled.
- New guard `person_for` / `check_person_access` in `backend/app/deps.py`; only the wound routes use it so far.
- Migrations: `c9d0e1f2a3b4` → `d0e1f2a3b4c5` (compact, data-only) → `e1f2a3b4c5d6` (wound tables). Up/down/up
  from the live revision on SQLite; **not run on PostgreSQL**.
- Tests: backend 256, mcpserver 18, frontend 88 + build, iOS unit 40. Web and iOS checked against a local server
  (iPhone 17 simulator): wound list, chart, photos, entry save with warning box, compact sizing.
- **Not verified**: Postgres migration; iOS camera / photo-picker upload on a device; PDF share sheet; iPad;
  iOS UI tests (not run); parent account on the ported iOS build; photo capture from a phone browser.

**Abandoned**: `claude/wound-monitoring-diabetic-61b8f9` was the same work built on stale `main` (36 conflicts
with this line). Superseded by this branch; safe to delete.

**Next**: rehearse the two migrations on a throwaway `postgres:16` with the live dump, deploy the backend to Atlas
(creates the `woundphotos` volume), then build 1.3 with `ios/scripts/testflight.sh`. Ask the wound-care nurse what
they want recorded (`family-hub#128`).

**Found, not fixed**: `docker-compose.yml` has no volume for `/data/family-photos`, so Today-rotation photos are
lost when the api container is rebuilt.

## 2026-11-09 21:30 EST — Mac (guapo) — 1.2 installed and signed in on Marc-Andre's phone

- App Store Connect: the app is named "Family Care" (Apple ID 6791576079). `FamilyCare-Test Group` (internal) had
  0 testers, which is why no build ever showed in TestFlight; Marc-Andre's account was added. Parents / other
  family still need adding (team user first, then the group).
- First sign-in failed with "Couldn't reach the server": the default address `https://atlas.tail8d54ec.ts.net`
  needs Tailscale on the phone. Server was up and had logged no attempt. He is now signed in (Tailscale on, or
  `https://family.guapo613.beer` typed in; not confirmed which).
- Idea, not done: make the public address the default or a fallback in the next build.
- Still open: rotate admin password (`family-hub#101`), GitHub push blocked on private data, auto-updater off,
  branch not pushed anywhere, no walk-through of the hospital screens on the real phone reported yet.

## 2026-11-09 21:11 EST — Mac (guapo) — iOS 1.2 uploaded to TestFlight

- `xcodebuild -exportArchive` reported "Upload succeeded": FamilyHub **1.2 (202611092107)**, bundle id
  `com.blanke.homeboard`, team `GWB7DQCGVD`, built from merge `de42ef1` (+ log commits). Uploaded from this Mac
  with the Xcode account (signed in tonight), not from GitHub.
- First two attempts failed with "PLA Update available" until the updated Apple developer agreement was accepted;
  it took about two minutes to take effect.
- Not verified: that the build finished processing, is on the internal testers group, and opens on a real phone
  against the live server.
- Still open: admin password rotation (`family-hub#101`), GitHub push blocked on private data, auto-updater off.

## 2026-11-09 21:05 EST — Mac (guapo) — merged branch DEPLOYED to Atlas

- Verifier pass on merge commit `de42ef1`: DoD, migrations, backend/frontend diffs vs the live line, iOS all pass.
  Its one FAIL is publishing: this branch must not go to public GitHub as-is (see below).
- Atlas, in order: `family-hub-update.timer` **disabled** (`sudo systemctl disable --now`), DB dumped to
  `/opt/stacks/family-hub/backup-pre-merge-20261109-205837.sql`, running images tagged
  `family-hub-{api,mcp}:pre-merge-20261109-205837`, old (mixed) source archived at
  `/opt/stacks/family-hub-src-pre-merge-20261109-205837.tgz`.
- Migrations rehearsed on a throwaway `postgres:16` loaded with that dump (upgrade, downgrade to `b8c9d0e1f2a3`,
  upgrade again), then the real deploy: source replaced with `git archive de42ef1` (backend, frontend, mcpserver,
  scripts, docs, compose; `.env` and backups kept), `docker compose up -d --build`.
- Result: api + mcp up, 0 restarts; `alembic current` = `c9d0e1f2a3b4`; `/healthz` 200 on the tailnet and on
  `family.guapo613.beer`; new endpoints answer 401 JSON; row counts unchanged (13 medications, 2 people, 6 users).
  Not checked: a logged-in walk through the live web UI (needs the real login).

**Rollback**: `docker tag family-hub-api:pre-merge-20261109-205837 family-hub-api:latest` (same for mcp), restore the
`.tgz`, `alembic downgrade b8c9d0e1f2a3` is not needed if the dump is restored instead.

**Open**
1. The auto-updater stays off. Do not re-enable it until GitHub main equals this branch, or it will overlay old
   GitHub main onto the server again.
2. Push to GitHub is blocked: real family names / birth dates / a doctor's contact are in `backend/app/seed.py`,
   `docs/reference-family-birthdays.md`, and in this branch's history (`0cc6712` onward). Removing them from the tip
   is not enough. Options: make `mblanke/Family-Care` private first, or push a squashed, scrubbed tree.
3. TestFlight 1.2: either Xcode sign-in on this Mac + `ios/scripts/testflight.sh`, or after (2) the GitHub workflow.
4. Rotate the admin password (`family-hub#101`): still public on GitHub.

## 2026-11-09 (late night) — Mac (guapo) — GitHub main merged into this branch

Marc-Andre chose "merge GitHub first". `github` remote added (`mblanke/Family-Care`); `github/main` (`d774f1c`)
merged into `claude/testflight-update-features-d7150d`. 55 conflicts resolved:

- **Backend**: live-server code kept; GitHub's BP printout fix came in clean. Migration chain is now
  `b8c9d0e1f2a3` (live DB) -> `b1c4e2f9a7d3` (Mom's colour, re-parented; never applied anywhere) -> `c9d0e1f2a3b4`
  (care log). Checked up/down/up on SQLite from the live revision; not run on PostgreSQL.
- **Web**: the live (modernize) screens were kept, because the redesign was built on the old frontend that lacks
  notes, bills, pillbox etc. The liquid metal look was ported as a layer instead: fonts (Sora, Atkinson
  Hyperlegible), platinum ground, glass cards, chrome secondary buttons, metal action pills, field and dialog
  styles, 22px base text, 64px targets, new icons. Applied through tokens and the shared shadcn button / card /
  input / dialog, so every screen picks it up. **Not ported**: the redesign's per-screen layouts, SVG icon set,
  and its content-review copy changes; its old-frontend-only components were dropped. Dark mode still follows
  the device on the web (flat tokens, no metal).
- **iOS**: GitHub's liquid metal port taken for every screen, then Builds A/B re-applied on top in that style:
  five tabs, Today dashboard, Care log, Summary + PDF, contact edit, optimistic lists, shared Dad/Mom choice,
  FamilyHub name, light only, per-build number. Version **1.2** (1.1 build 1 is already on TestFlight).
- Tests: DoD green (frontend 72, backend 217), mcpserver 18, iOS unit 27, iOS UI 4 against the local server.
  Web checked in the browser against the local server (login + Today).

**Before any push to public GitHub**: `backend/app/seed.py` on this branch (from modernize) contains real family
names, birth dates, phone numbers and a doctor's email. GitHub main has never had them. Needs a decision
(private repo, or move the seed data out of the repo).

**Still to do**: pause `family-hub-update.timer`, DB backup, deploy, push, TestFlight upload.

## 2026-11-09 (night) — Mac (guapo) — deploy to Atlas STOPPED before any change

Nothing was changed on Atlas. Read-only inspection found three lines of work that were never joined:

| Line | Where | Has |
|---|---|---|
| modernize | `origin/ui/modernize-2026` on git.guapo613.beer; **the running api image (built 2026-07-16), DB at `b8c9d0e1f2a3`** | notes, bills, pillbox, check-in, care feed, push |
| GitHub main | `github.com/mblanke/Family-Care` (public), head `d774f1c` 2026-09-27 | liquid metal redesign (web + iOS "1.1"), deploy workflow, Atlas auto-updater, migration `b1c4e2f9a7d3`. **Not** modernize |
| this branch | local only | modernize + old iOS + Builds A/B |

- `family-hub-update.timer` on Atlas pulls GitHub main every 5 min, copies it over `/opt/stacks/family-hub`
  (now a mix of modernize and GitHub main files) and rebuilds. **The build has failed every run since 2026-09-26**
  (TypeScript errors from the mixed tree), so the live site still runs the July image. If it ever succeeded it would
  replace modernize with GitHub main, whose migrations do not know the live DB revision.
- A hand deploy into that directory would be overlaid again within 5 minutes. Pause the timer first
  (`sudo systemctl disable --now family-hub-update.timer`) — needs Marc-Andre's go-ahead.
- TestFlight: GitHub Actions uploaded successfully on 2026-09-26 (version 1.1, build 1; secrets `ASC_*` are set there).
  That build should not expire until about 2026-12-25: check the TestFlight app for it. The GitHub workflow is the
  no-sign-in upload path (earlier note that the workflow was unusable is wrong: it runs on GitHub, not the git server).
- Trial merge of GitHub main into this branch: 55 conflicts (27 `frontend/src`, 18 `ios/FamilyHub`, rest config).
- **The admin password in `TodoFlowUITests.swift` is on public GitHub** (commit `05b1866`), and the site is reachable
  publicly through DockFlare with app login as the only gate. Rotate it now (`family-hub#101`).

**Decision needed:** (a) pause updater, deploy this branch now, reconcile with GitHub main later; or
(b) merge GitHub main into this branch first (55 conflicts), then deploy and push so one source of truth feeds
the updater and TestFlight.

## 2026-11-09 (later) — Mac (guapo) — Build B written, not deployed, not uploaded

**Done** (Kanzo `family-hub#102`)
- Backend: care log on `notes` (`kind`, `staff_name`, `occurred_at`, `resolved_at`, `POST /api/notes/{id}/resolve`),
  `hospital_stays` (+ one open stay per person), person profile, `GET /api/people/{pid}/summary`, new contact roles,
  `in_hospital` / `questions_open` care-feed items, migration `c9d0e1f2a3b4`.
- iOS 1.1: five tabs (Today, Care, Meds, Lists, More), Today dashboard, Care log, Summary for staff + PDF,
  contact edit, optimistic lists with in-place edit, web palette (light only), Dad/Mom choice shared and remembered.
- Fixed in passing: BP PDF was rendered upside down; hard-coded admin password removed from `TodoFlowUITests`
  (still in git history: rotate it, `family-hub#101`).
- Tests: `scripts/dod.sh` green (frontend 68, backend 216), mcpserver 18, iOS unit 26, iOS UI 4 against a local
  server (sqlite + seed on :8099). Independent verifier pass done; its findings fixed except those listed below.

**Not done / not verified**
- Not deployed to Atlas. The 1.1 app needs the new endpoints, so deploy before uploading 1.1.
- Migration exercised on SQLite only, not PostgreSQL 16.
- Nothing uploaded to TestFlight (still blocked on Xcode sign-in). No real-device run.
- Swipe actions on lists were not built (tap a row to edit instead). Long summaries export as one tall PDF page.
- Parent accounts can still post notes / check off questions through the API (pre-existing "any role" rule for notes).

**Next**
1. Xcode sign-in -> decide: upload 1.0-compatible build first, or deploy backend then upload 1.1 directly.
2. Deploy: `atlas-deploy-stack` to `/opt/stacks/family-hub` from this branch (take a DB backup first).
3. Build C (`family-hub#104`), Build D incl. Dexcom glucose via Apple Health (`family-hub#105`).

**Local test server recipe**: create tables with `Base.metadata.create_all`, run `app.seed.seed`, start uvicorn on
127.0.0.1:8099 with `DATABASE_URL=sqlite:///…` and `CARE_TICK_MINUTES=0`; point the simulator at it with
`xcrun simctl spawn booted defaults write com.blanke.homeboard fh.serverURL http://localhost:8099`.

## 2026-11-09 — Mac (guapo) — branch `claude/testflight-update-features-d7150d`

**Why:** TestFlight build expired (90 days). Dad is in hospital; hospital features wanted next.
Plan (Builds A-D): Kanzo `family-hub#100`; full plan in `~/.claude/plans/i-need-an-updated-happy-fog.md` on the Mac.

**Done**
- Merged `origin/ui/modernize-2026` (the code the live server runs; it answers `/api/config`) into this branch,
  so the native iOS app (`ios/`, from `main`) and the current server code are together for the first time.
- Build A prep: display name "FamilyHub", build number now comes from `CURRENT_PROJECT_VERSION`,
  light appearance only, new `ios/scripts/testflight.sh` (xcodegen -> archive -> upload), `ios/README.md` updated.
- Baseline: frontend 68 tests, backend 196, mcpserver 18 (needs `PYTHONPATH=../backend:.`), iOS unit 7: all pass.
- Simulator check against a local copy of the merged server (sqlite + seed): login, Today, Schedule,
  Medications (with the newer `times` field), BP, Contacts all load.
- Unsigned Release archive succeeds; archive carries the timestamp build number.

**Blocked**
- Upload needs Marc-Andre signed in at Xcode > Settings > Accounts on this Mac (no account, no API key on disk).
  Then: `ios/scripts/testflight.sh`.

**Next**
1. After sign-in: check App Store Connect for which bundle id has the TestFlight record
   (`com.blanke.homeboard` native vs `beer.guapo613.familyhub` wrapper), then run the script.
2. Build B (1.1): hospital features (care log on `notes`, `hospital_stays`, profile, summary) + UI rework.
3. Confirm which commit `/opt/stacks/family-hub` on Atlas runs (not yet checked over SSH).

**Notes**
- `pip install -e backend` fails (setuptools flat layout: `app` + `migrations`); install the dependency list instead.
  The Dockerfile is unaffected (it installs before copying the source).
- The app's Today title shows the server's `APP_DISPLAY_NAME` ("Home Board" by default); change it in the
  server `.env` on Atlas to match "FamilyHub".
- Nothing pushed.

## 2026-12-12 — Mac (guapo) — branch `claude/ui-ux-fixes` (cut from `claude/wound-log-on-live`)

**Why:** UI/UX review (`docs/ui-ux-review-2026-12-12.md`, iOS 25/40, web 21/40), then "do it all". Kanzo `family-hub#152`.

**Done**
- Backend: `DELETE /api/bp/{id}` (parents only their own readings); `ReadingOut.recorded_by`;
  appointment occurrences carry `recurrence`, `recur_day`, `series_start` (edits keep the series anchor).
- Web + iOS: parent defaults to own record ("You"); BP starts empty, typed entry, Undo, delete with
  confirm; Sign out hidden for parents / confirmed for others; text size Standard/Large for parents,
  no wrap; pillbox on parent Today with med names; load-failure retry cards; wound warning modal (iOS),
  drafts, grouped form; 5-tab parent nav, admin phone bottom bar, no 390px overflow; focus rings;
  daylight night hours + dark hero; per-screen error boundary; plain error copy; recurring-edit copy.
- DoD: frontend build + 111 tests, backend 258, iOS build + 64 unit tests (4 UI tests skipped: need creds).

**Not done / next**
1. Not deployed, not pushed, no TestFlight build. Deploy backend first (new fields are additive; older
   apps ignore them), then upload iOS 1.4 with `ios/scripts/testflight.sh`.
2. iOS screens other than Login not checked on a simulator against a server (local server recipe above).
3. Known shortcuts (`// shortcut:` in code): wound drafts keep text not photos; iOS drafts in UserDefaults
   (plain text, cleared on sign-out); unticking "monthly" on an edit collapses the series to one date.

## 2026-12-12 (later) — Mac (guapo) — branch `claude/ui-ux-fixes` — security audit

**Done**
- Unit-review security audit (31 units + second check + cross-unit + dependency reachability + chain step).
  Report on the Mac only: `~/security-audit-skill/family-hub/run-1/FINAL-REPORT.md` (33 findings:
  critical 2, high 1, medium 6, low 24; no dependency advisory reachable).
- Fixed critical/high: API refuses to start with a placeholder/short `SESSION_SECRET`; seed refuses an
  empty/placeholder `ADMIN_PASSWORD` (default "admin" removed); BP export HTML now escapes note, name,
  doctor label (stored XSS). Regression tests added; DoD green (frontend 111, backend 268).

**Before deploying (blocking)**
- Check Atlas `.env`: `SESSION_SECRET` must be ≥32 random chars or the API will not start. If the admin
  password on the live server was ever "admin" or the placeholder, change it; if SESSION_SECRET was a
  placeholder, rotate it (signs everyone out).

**Next**: medium findings in Kanzo family-hub#153. Backend has no Python lockfile, so its deps weren't checked.

## 2026-12-12 (deploy) — Mac (guapo) — `main` @ 554e742

- Pushed `claude/ui-ux-fixes` to `main` on both remotes (GitHub + Gitea), fast-forward. `main` is now the live line.
- Atlas auto-deploy timer is DISABLED, so deployed by hand: DB backup
  `/opt/stacks/family-hub/backup-pre-uiux-sec-20261212-111711.sql` (complete dump, 24 tables), `git archive`
  into the stack dir (.env untouched), `docker compose up -d --build`. Atlas had been on 2026-11-09 code, so
  this also shipped the wound log. Alembic at head, wound tables present, public healthz 200.
- Atlas .env checked (lengths only): SESSION_SECRET 64, ADMIN_PASSWORD 16, MCP_TOKEN 64, all custom, mode 600.
- Next: TestFlight 1.4 for the iOS fixes (`ios/scripts/testflight.sh`); medium findings family-hub#153.

## 2026-12-12 (TestFlight) — Mac (guapo)

- iOS 1.4 build 202612121739 uploaded to TestFlight (`bash ios/scripts/testflight.sh`; the script isn't +x here).
  Carries the UI/UX fixes. Expires ~2027-03-12.

## 2026-12-12 (medium findings) — Mac (guapo)

- Fixed the 6 medium audit findings (family-hub#153), committed on `claude/ui-ux-fixes`, NOT pushed or deployed:
  monthly appts on the 29th-31st clamp (was a 500 for everyone), recurrence limited to none|monthly; push skips
  deactivated users; voice /execute re-checks person access + BP/slot values; mcp refuses to start without a
  32+ char non-placeholder MCP_TOKEN (Atlas has a 64-char one); iOS re-login only to the server that accepted the
  password (existing installs sign in once after updating).
- DoD passed; mcpserver tests (not in DoD) pass with `PYTHONPATH=backend:.`; iOS tests pass.
- Next: push + deploy backend/mcp; the iOS fix needs a TestFlight 1.5.

## 2026-12-12 (deploy 2) — Mac (guapo) — `main` @ 31ef457

- Pushed medium-finding fixes to both mains and deployed to Atlas by hand. Backup
  `/opt/stacks/family-hub/backup-pre-medium-20261212-231038.sql` (24 tables, complete). api/mcp/db up, healthz 200,
  public 200, mcp started with the token guard and returns 401 without a token.
- Next: TestFlight 1.5 for the iOS re-login fix.

## 2026-12-12 (TestFlight 1.5) — Mac (guapo)

- iOS 1.5 build 202612122315 uploaded to TestFlight. Carries the re-login host binding (audit X-94c784548e);
  users already signed in will be asked to sign in once after updating. Expires ~2027-03-12.

## 2026-12-13 (low findings) — Mac (guapo)

- Fixed the audit's low findings on `claude/ui-ux-fixes`, committed, NOT pushed or deployed. Includes a
  migration (`f2a3b4c5d6e7`, users.session_version, tested up/down on Postgres 16).
  - Logout now revokes the session on every device for that account (old tokens count as version 0, so the
    deploy signs nobody out). Login backs off per username + CF-Connecting-IP after 5 misses (429, under a
    lock); unknown users cost a bcrypt; session cookie gets Secure when reached over https.
  - scan_id regex, birthday range/date checks (bad stored rows skipped), voice transcript <= 500, appointment
    window <= 400 days, length caps on input text, 20 GB wound-photo quota (507), 20 MB request-body cap.
  - MCP note bodies returned as `untrusted_body` with author role. Web: ?tab=__proto__ fix, logout drops push
    and `fh.*` drafts, wound drafts keyed by user. iOS: https-only server, ATS http exception removed,
    sign-out deletes the cookie locally.
- Owner decision 2026-12-13: parents may act for each other, so findings 27/28 are skipped and the voice
  person check was relaxed (exists/BP/slot checks stay).
- Not fixed: push register/unregister owner check and deploy-workflow accept-new (primitives); Cloudflare rate
  rule on /api/auth/login (outside repo).
- Reviewed by code-reviewer and verifier; their should-fixes applied (per-IP backoff, lock, tz 500, Secure
  cookie, iOS keeps the user on a 429, web input maxLength defaults, README limits). The https ts.net address
  answers 200, so dropping the iOS http exception is safe.
- DoD passed (290 backend, 112 web); mcpserver and iOS tests pass. Next: push + deploy (runs the migration),
  then TestFlight 1.6.

## 2026-12-13 (deploy 3) — Mac (guapo) — `main` @ 9e21657

- Pushed low-finding fixes to both mains and deployed to Atlas by hand. Backup
  `/opt/stacks/family-hub/backup-pre-low-20261213-090143.sql` (24 tables, complete). Migration f2a3b4c5d6e7
  applied (6 users, session_version 0, nobody signed out). healthz 200 (public + ts.net), bad login 401,
  20 MB cap returns 413 on the API, mcp 401 without token.
- Next: TestFlight 1.6 for the iOS changes (https-only, cookie clear, 429 handling).

## 2026-12-13 (TestFlight 1.6) — Mac (guapo)

- iOS 1.6 build 202612130904 uploaded to TestFlight: https-only server address, sign-out clears the cookie
  locally, a 429 on silent re-login keeps the user signed in. Expires ~2027-03-13.

## 2026-12-13 (close-out) — Mac (guapo) — `main` @ this commit

State: everything from the 2026-12-12/13 sessions is shipped. Nothing uncommitted.
- `main` (GitHub + Gitea) is now the live line; `claude/ui-ux-fixes` == `main`. The older
  `claude/testflight-update-features-d7150d` / `claude/wound-log-on-live` lines are merged into it.
- Atlas runs `main` (migration head f2a3b4c5d6e7). Auto-deploy timer is still DISABLED: deploy by hand
  (backup → `git archive | tar -x` → `docker compose up -d --build`). Backups from these deploys are in
  `/opt/stacks/family-hub/backup-pre-*.sql`; prune when no longer needed.
- iOS on TestFlight: 1.6 build 202612130904 (expires ~2027-03-13).
- Security audit (~/security-audit-skill/family-hub/run-1 on the Mac): critical/high/medium/low fixed.
  Kanzo: #152 (UI/UX), #153 (mediums), #156 (lows) all in review for the owner.
- Owner decision: parents may read/write for each other (meds, BP, notes, voice).

Open / next (none started):
- Cloudflare rate-limit rule on `/api/auth/login` (edge, outside repo).
- Primitives left: push register/unregister has no owner check; `.github/workflows/deploy-atlas.yml` uses
  ssh `accept-new` (pin the host key if auto-deploy is re-enabled).
- Partial: uploads parsed before auth (20 MB cap); no wound-entry rate limit (20 GB quota).
- Backend has no Python lockfile, so its dependencies were never advisory-checked.
- Web app not clicked through after the last deploys; iOS builds not installed on a device by me.

## 2026-12-13 (lockfile) — Mac (guapo)

- Added `backend/requirements.lock` (91 packages, hashed, Linux x86_64 / py3.13), pinned to exactly what the
  live api container ran. Both Dockerfiles now `pip install --require-hashes -r requirements.lock` instead of
  resolving `pyproject.toml` at build time. Verified: amd64 image freeze == Atlas freeze; DoD and mcpserver
  tests pass in a venv built from the lock. Not deployed (no version change; next deploy rebuilds the same set).
- Next: the backend deps can now be advisory-checked (OSV), which was the audit's open gap.

## 2026-12-13 (backend dependency check) — Mac (guapo)

- OSV check of all 91 packages in `backend/requirements.lock` (direct + transitive): 0 advisories, 0 query
  errors (control: starlette 0.27.0 returns 14, so the query works). Output on the Mac:
  `~/security-audit-skill/family-hub/run-1/deps-py/`. The audit's "backend deps never checked" gap is closed.
- Note: the skill's scan-deps reads `requirements*.txt`, not `requirements.lock`; I scanned a scratch copy.
  Re-check after any lock upgrade.

## 2026-12-13 (final close-out) — Mac (guapo) — `main` @ this commit

Supersedes the earlier close-out's open list. Nothing uncommitted; nothing in progress.
- Live: Atlas runs `main` (migration head f2a3b4c5d6e7); iOS 1.6 build 202612130904 on TestFlight.
- Deploys are manual (auto-deploy timer DISABLED). Images now install `backend/requirements.lock` (hashed,
  pinned to what Atlas ran); edit pyproject.toml → regenerate the lock (command in its header).
- Security audit fully worked: critical/high/medium/low fixed; backend deps OSV-checked (0 advisories).
  Kanzo #152, #153, #156 in review for the owner.
- Owner decision: parents may read/write for each other (meds, BP, notes, voice).

Still open (none started):
- Cloudflare rate-limit rule on `/api/auth/login` (edge, owner's call).
- Primitives: push register/unregister has no owner check; deploy workflow ssh `accept-new`.
- Partial: uploads parsed before auth (20 MB cap); no wound-entry rate limit (20 GB quota).
- Not done by me: click-through of the web app after the last deploys; installing iOS builds on a device.

## 2026-12-13 (backup prune) — Mac (guapo)

- With the owner's OK, deleted on Atlas `/opt/stacks/family-hub`: the 7 older `backup-pre-*.sql` dumps
  (2026-06-26 to 2026-12-12), `.env.bak.20261120-153444` and `docker-compose.yml.bak.1782598086`.
  Kept: `backup-pre-low-20261213-090143.sql` (taken right before the current deploy). Stack still up.
- Open: the repo documents no scheduled or off-box DB backup (README "Data & backup" is a manual
  `pg_dump`). After the prune, `backup-pre-low-20261213-090143.sql` is the only dump in the stack folder.
  Whether Atlas backs up the `pgdata` volume elsewhere was not checked.

Session closed 2026-12-13. Tree clean; `main` == `claude/ui-ux-fixes`; nothing in progress.

## 2026-12-13 (nightly DB backup) — Mac (guapo)

- Added `scripts/atlas-backup/` (backup-db.sh + family-hub-backup.{service,timer}), modelled on sharp-edge's
  backup. Installed and enabled on Atlas; next run Mon 03:45ish. First run: `familyhub-20261213-121109.dump`
  (83 KB, 24 tables, 6 users) on the NAS at `/mnt/media/Backups/family-hub/`, 14-day retention, refuses to run
  if the NAS isn't mounted.
- Restore tested into a throwaway DB in the db container: 24 tables, 6 users, 13 meds, alembic f2a3b4c5d6e7,
  identical to live; scratch DB dropped. README "Data & backup" documents install, check and restore.
- Closes the "no scheduled backup" open item. Not done: no alert on failure (a failed run only shows in
  `systemctl --failed` / journal); dumps on the NAS are unencrypted health data.
- Incident: a malformed command of mine piped the tar of these files into a remote shell before the real
  install. Checked: home dir, stack and live DB untouched; at most it created the backup folder.

## 2026-12-13 (close-out) — Mac (guapo) — `main` @ this commit

- The earlier "Open: no scheduled or off-box DB backup" item is DONE (nightly backup above).
- Open items now: Cloudflare login rate rule (owner); push endpoint owner check and deploy-workflow
  `accept-new` (primitives); uploads parsed before auth; no wound-entry rate limit; backup failure alert +
  encrypted dumps (Kanzo #160); web click-through and on-device iOS check not done by me.
- Kanzo in review for the owner: #152, #153, #156. Tree clean; nothing in progress.

## 2026-12-13 (backup alert) — Mac (guapo)

- `family-hub-backup.service` now has `OnFailure=ntfy-failure@%n.service` (Atlas's shared alert unit →
  ntfy topic `nsm-alerts`, with the last 12 log lines). Installed on Atlas.
- Tested with a temporary override that forced one failure: the alert reached ntfy ("Atlas:
  family-hub-backup.service failed"). Override removed, unit reset; a real run right after was ok
  (`familyhub-20261213-122320.dump`, 24 tables, 6 users). One labelled TEST alert was sent to nsm-alerts.
- Kanzo #160: alert half done; encrypting the dumps remains.

## 2026-12-13 (close-out) — Mac (guapo) — `main` @ this commit

- Backup failure alert is DONE (entry above); of Kanzo #160 only encrypting the NAS dumps is left.
- Other open items unchanged from the previous close-out: Cloudflare login rate rule (owner); push endpoint
  owner check and deploy-workflow `accept-new`; uploads parsed before auth; no wound-entry rate limit;
  web click-through and on-device iOS check not done by me.
- Kanzo in review for the owner: #152, #153, #156. #160 still todo. Tree clean; nothing in progress.

## 2026-12-13 (encrypted backups) — Mac (guapo)

- Nightly dumps are now GPG-encrypted on the way to the NAS (`familyhub-*.dump.gpg`); plaintext never lands
  there. Dedicated key "Family Hub backup" (fpr A9B45BFD4C612980A1B42E8A02AD5B623CBD5F17, ed25519 + cv25519
  subkey, no passphrase, no expiry), made with `gpg --quick-gen-key` + `--quick-add-key ... encr`.
  Public key: Atlas `~/.config/family-hub-backup/backup-key.pub.asc`. Private key: Atlas
  `~/.config/family-hub-backup/gnupg/` and `backup-key.secret.asc` (600), plus a copy on the Mac at
  `~/.config/family-hub-backup/backup-key.secret.asc` (600). Neither is in the repo or on the NAS.
- Tested: run at 16:04 ok (24 tables, 6 users); decrypted with Atlas's key and restored into a throwaway DB:
  identical to live (24 tables, 6 users, 13 meds, alembic f2a3b4c5d6e7); the Mac key also decrypts it.
- Today's 2 earlier plaintext dumps encrypted in place (decrypt matched byte-for-byte, original dates kept),
  then the plaintext removed. Kanzo #160 done -> review.
- Owner to do: save the private key in a password manager. Not changed: `backup-pre-low-*.sql` in the stack
  folder on Atlas's own disk is still plaintext (local, not on the NAS).

## 2026-12-13 (close-out) — Mac (guapo) — `main` @ this commit

- Nightly backup is complete: verified, alerting (ntfy), encrypted (GPG). Kanzo #160 in review.
- Owner to do: save the backup private key in a password manager (copies only on Atlas and the Mac).
- Still open: Cloudflare login rate rule (owner); push endpoint owner check and deploy-workflow
  `accept-new`; uploads parsed before auth; no wound-entry rate limit; plaintext `backup-pre-low-*.sql` on
  Atlas's local disk; web click-through and on-device iOS check not done by me.
- Kanzo in review for the owner: #152, #153, #156, #160. Tree clean; nothing in progress.

## 2026-12-13 (encrypt local dump) — Mac (guapo)

- On Atlas, `backup-pre-low-20261213-090143.sql` is now `.sql.gpg` (same backup key, mode 600, original date
  kept); decrypt matched byte-for-byte, then the plaintext was removed. No plaintext dumps left in the stack
  folder or on the NAS.
- Deploy step change: take the pre-deploy dump with the encrypted one-off command in README "Data & backup"
  (`pg_dump | gpg --recipient-file ... -o backup-pre-<ts>.sql.gpg`), not `> backup-pre-<ts>.sql`.

## 2026-12-13 (close-out) — Mac (guapo) — `main` @ this commit

- Plaintext local dump item is DONE (entry above): no plaintext DB dumps on Atlas or the NAS.
- Owner to do: save the backup private key in a password manager (copies only on Atlas and the Mac).
- Still open: Cloudflare login rate rule (owner); push endpoint owner check and deploy-workflow
  `accept-new`; uploads parsed before auth; no wound-entry rate limit; web click-through and on-device iOS
  check not done by me.
- Kanzo in review for the owner: #152, #153, #156, #160. Tree clean; nothing in progress.

## 2026-12-13 (push owner check) — Mac (guapo) — committed on `claude/ui-ux-fixes`, NOT pushed or deployed

- `/api/push/unsubscribe` now deletes only the caller's own subscription (still always 204, so it doesn't
  reveal whether another account's endpoint exists).
- `/api/push/subscribe` on an endpoint owned by another account returns 409 unless the request carries that
  subscription's same p256dh/auth keys (the same browser, e.g. a shared iPad after a user switch).
- Tests: service + API tests for both; DoD passed (293 backend tests), MCP tests 22 passed.
- Next: push to main and deploy when the owner asks. No migration.

## 2026-12-13 (deploy: push owner check) — Mac (guapo)

- Pushed 074297c to main (GitHub + Gitea) and deployed to Atlas. Encrypted pre-deploy dump:
  `backup-pre-pushowner-20261213-180902.sql.gpg` (decrypts; 24 tables of data).
- Checks: healthz 200 (local + public), alembic f2a3b4c5d6e7 (head, no migration), api/mcp restarted,
  db healthy, MCP 401 without token, unauthenticated `/api/push/unsubscribe` 401, new code in the container,
  no errors in api logs.
- Open items now: Cloudflare login rate rule (owner); deploy-workflow ssh `accept-new`; uploads parsed
  before auth; no wound-entry rate limit; owner to save the backup private key; web click-through and
  on-device iOS check not done by me.

## 2026-12-14 — Mac (guapo)

- The push-owner deploy (2026-12-13 18:09) broke the nightly backup: git stored `backup-db.sh` as 100644
  (repo has `core.fileMode=false`), `git archive` wrote it non-executable, and the 03:48 run failed with
  203/EXEC. The ntfy alert fired as designed.
- Fixed: chmod +x on Atlas, `git update-index --chmod=+x` (now 100755 in git). Manual run 21:00 ok
  (`familyhub-20261214-210057.dump.gpg`, 24 tables, 6 users). Next timer run 03:46.
- New version confirmed live: api/mcp running the owner-check code, public healthz 200.

## 2026-12-14 (close-out) — Mac (guapo) — `main` @ this commit

- Live: Atlas runs main (push owner check deployed; no migration, head f2a3b4c5d6e7). iOS: TestFlight 1.6
  (build 202612130904) is current; no ios/ changes since, and the app doesn't call /api/push, so no new build.
- Backups: nightly encrypted backup fixed (exec bit), 21:00 manual run ok; first unattended run since the
  fix is 2026-12-15 03:46, not yet seen.
- Owner to do: save the backup private key in a password manager.
- Still open: Cloudflare login rate rule (owner); deploy-workflow ssh `accept-new`; uploads parsed before
  auth; no wound-entry rate limit; web click-through and on-device iOS check not done by me.
- Kanzo in review for the owner: #152, #153, #156, #160. Tree clean; nothing in progress.

## 2026-12-14 (parent mode) — Mac (guapo) — committed on `claude/ui-ux-fixes`, NOT pushed or deployed

- Parent mode Today (review "bigger move" 1), web + iOS: three things only — today's pillbox, "We're doing
  fine today" check-in, and a Call card (family contacts as big green buttons, emergency contacts below in
  red). The header keeps greeting, date, the next appointment still ahead today, Read the day, and the
  notifications button. Family/admin Today is unchanged.
- Owner decisions 2026-12-14: Call rings "family" contacts + emergency; new contact role `family` (backend
  CONTACT_ROLES, web + iOS role lists; no migration, role is a plain string). Person picker stays on Meds/BP
  (parents help each other). Sign-out hidden + Standard/Large text were already done on 2026-12-12.
- iOS now has the check-in (it had none); `TodayData.checkedInToday` optional for older servers.
- Checks: DoD passed (frontend 114, backend 294), MCP 22, iOS app + tests compile (build-for-testing, no
  errors/warnings). Web looked at in demo mode at 768 and 390 px (no overflow). Impeccable detector clean.
- NOT checked: iOS unit tests not run and the iOS screen not seen (simulator access request unanswered).
- Next: someone adds the kids' numbers as "Family" contacts; push + deploy backend/web; iOS 1.7 TestFlight.

## 2026-12-14 (deploy: parent mode) — Mac (guapo)

- Pushed 7651fde to main (GitHub + Gitea) and deployed to Atlas. Encrypted pre-deploy dump:
  `backup-pre-parentmode-20261214-225052.sql.gpg` (decrypts; 24 tables of data).
- Checks: healthz 200 (local + public), alembic f2a3b4c5d6e7 (head, no migration), api/mcp restarted, db
  healthy, `family` contact role live, MCP 401 without token, public web bundle contains the parent-mode
  Call card, backup script kept mode 775, no errors in api logs.
- Still to do: add the kids' numbers as "Family" contacts; iOS parent mode needs a simulator look and a 1.7
  TestFlight build (iOS tests not run yet).

## 2026-12-14 (iOS 1.7) — Mac (guapo)

- iOS 1.7 (build 202612142257) uploaded to TestFlight: parent mode Today (pills, check-in, call) and the
  Family contact role. Upload succeeded; Apple processing takes a few minutes.
- NOT checked: iOS unit tests not run and the screen not seen (simulator access not granted); app + tests
  compile cleanly. Check parent mode on the iPad once 1.7 installs.

## 2026-12-14 (close-out) — Mac (guapo) — `main` @ this commit

- Live: Atlas runs main with parent mode (no migration, head f2a3b4c5d6e7). iOS 1.7 build 202612142257 on
  TestFlight (parent mode); iOS tests not run and screen not seen yet.
- Owner to do: add the kids' numbers as "Family" contacts; check parent mode on the iPad after 1.7 installs;
  save the backup private key in a password manager.
- Next UI/UX "bigger moves" (docs/ui-ux-review-2026-12-12.md): full-screen one-step capture flows,
  schedule "this one / all future", consistency pass, login without Tailscale jargon.
- Still open: Cloudflare login rate rule (owner); deploy-workflow ssh `accept-new`; uploads parsed before
  auth; no wound-entry rate limit.
- Kanzo in review for the owner: #152, #153, #156, #160. Tree clean; nothing in progress.

## 2026-12-15 (one date of a repeating appointment) — Mac (guapo) — committed, NOT pushed or deployed

- Backup check: the 2026-12-15 03:46 nightly backup ran on its own, ok (first unattended run after the fix).
- Review "bigger move" 3 (schedule): changing or cancelling a monthly appointment now asks "Just this date"
  or "Every month" (web month view + iOS schedule). Before, it always changed/cancelled every month.
- Backend: table `appointment_skips` (migration d9b12fc03e58, after f2a3b4c5d6e7);
  `POST /api/appointments/{id}/occurrences/{date}/cancel` skips one date; `PUT .../occurrences/{date}`
  skips it and creates a one-off with the new details (claimed driver carried over), one commit. 404 when
  the series has no repeat that day. All lists (Today, care brain, calendar, MCP) go through list_between,
  which applies the skips.
- Migration tested up/down/up on a throwaway postgres:16 on Atlas (live DB untouched). Caught and fixed a
  revision-id clash: my first id a7b8c9d0e1f2 already belongs to bill_paid_through.
- Checks: DoD passed (frontend 117, backend 297), MCP 22, iOS app + tests compile; web flow tried in demo
  mode (edit form shows both buttons; cancel dialog with 3 choices, now wraps instead of clipping).
- NOT checked: iOS tests not run, iOS screen not seen (simulator access not granted). Week view "start
  today" and "What I'm driving" from the same review item not done.
- Deploy note: this one HAS a migration (applies on API start); take the encrypted backup first.

## 2026-12-15 13:40 (deployed one date of a repeating appointment) — Mac (guapo)

- 7809c13 pushed to github + origin main and deployed to Atlas.
- Pre-deploy backup: backup-pre-appt-skips-20261215-133902.sql.gpg (encrypted, 600, decrypt check 24 tables).
- Verified: healthz 200 local + public; alembic current d9b12fc03e58 (head); appointment_skips exists (0 rows);
  api/mcp/db running; MCP POST without token 401; new route without login 401; api logs 0 errors; backup-db.sh 775.
- Still open: iOS part of this change is NOT on TestFlight (still 1.7) and its tests have not run; web not
  clicked through on the live site.

## 2026-12-16 17:10 (iOS 1.8 on TestFlight) — Mac (guapo)

- iOS 1.8 (build 202612161708) uploaded to TestFlight from 16b4272 + version bump: "Just this date / Every
  month" when changing or cancelling a repeating appointment (matches the live server since 2026-12-15).
- NOT checked: iOS tests not run and screens not seen (simulator access still not granted). Apple processing
  takes a few minutes before testers see it.

## 2026-12-16 (close-out) — Mac (guapo) — `main` @ this commit

- Live: server + web at 7809c13 (one date of a repeating appointment), migration d9b12fc03e58 applied
  2026-12-15. iOS 1.8 build 202612161708 on TestFlight. Tree clean; github, origin and Atlas all match.
- Nothing uncommitted, nothing in progress.
- Next step: on the iPad, open a repeating appointment in 1.8 and try "Just this date" and "Every month"
  for both change and cancel; do the same once on the live web.
- Open items: Cloudflare login rate rule (owner); deploy-workflow ssh `accept-new`; uploads parsed before
  auth; no wound-entry rate limit; owner to save the backup private key; owner to add the kids as Family
  contacts; iOS tests not run here (simulator access not granted). Review leftovers: full-screen one-step
  capture flows, week view starting today + "What I'm driving", consistency pass, login without Tailscale jargon.
- Kanzo family-hub #152, #153, #156, #160 in review (owner's to close).

## 2026-12-31 (iOS rides card) — Mac (guapo) — committed, NOT pushed, not on TestFlight

- Health check: public healthz 200; nightly backups current (last 2026-12-31 03:49, success).
- Review "Schedule" item finished. Server and web already started the week today and showed ride days, so
  only iOS changed: heading "The next 7 days"; card "Rides this week" (was "Rides someone is driving", even
  for unclaimed rides), unclaimed first; "I'll drive" / "Can't anymore" for admin + family; appointment
  cards show who is driving. No server change; uses the existing ride-claim route.
- Bug found, NOT fixed: claiming a ride on a monthly appointment claims every month (web too). Kanzo #187.
- Checks: DoD passed (frontend 117, backend 297); iOS app + tests compile.
- NOT checked: iOS tests not run, screen not seen. Xcode on this Mac needs setup (CoreSimulator 1174.21.0
  is older than Xcode's 1215.3.0); steps are in the desktop app's iOS Simulator panel.
- Next step: fix #187, then bump to 1.9 and upload.

## 2026-12-31 (monthly ride claims are per date) — Mac (guapo) — committed, NOT pushed or deployed

- Kanzo #187 fixed: "I'll drive" on a monthly appointment now covers that date only. New table
  `appointment_drivers` (migration 0ed915d66d65, after d9b12fc03e58). One-offs still use
  `appointments.driver_user_id`. `POST /ride-claim` takes `on` (date); monthly without it = 422, not a
  repeat date = 404. Web and iOS send it. Turning repeat on/off keeps the driver for that one date.
- Migration clears series-wide claims; live had none (2 appointments, 0 drivers, checked read-only).
- Checks: all DoD steps green, run in parallel rather than via scripts/dod.sh (build, frontend 117,
  backend 300), MCP 22, iOS app + tests compile, migration up/down/up on throwaway postgres:16 on Atlas.
- NOT checked: iOS tests not run (Xcode simulator needs setup); web not clicked through.
- Next step: push + deploy (encrypted backup first, HAS a migration), THEN upload iOS 1.9: against the old
  server its claims on a monthly ride would still cover every month.

## 2026-12-31 (first simulator run: two shipped bugs found and fixed) — Mac (guapo) — committed, NOT pushed or deployed

- Simulator now works here (iPad Pro 13", iOS 27.0). iOS unit tests ran for the first time: all pass.
- LIVE BUG, fixed: `GET /api/week` returned 500 whenever an appointment fell in the next 7 days, so Schedule
  failed on web and iOS (since 2026-06-22; confirmed on the live container's code, read-only). `OccurrenceOut`
  needed `from_attributes`. New test covers week + today with appointments in them.
- SHIPPED iOS BUG, fixed: tapping an appointment on Schedule opened a blank "New appointment" (stale sheet
  state, since 2026-07-16), so 1.8's "Just this date" was hard to reach. Now `.sheet(item:)`.
- VoiceOver no longer reads the ride badge twice.
- Seen working in the simulator against a throwaway local server: claim one monthly date, change just this
  date (driver kept), cancel just this date. NOT tried: "Every month" on iOS, web click-through, iPhone size.
- Checks: backend 301, frontend build + 117, iOS tests pass.
- Next step: push + deploy (encrypted backup first, migration 0ed915d66d65), then iOS 1.9.

## 2026-12-31 11:16 (deployed Schedule fix + per-date ride claims) — Mac (guapo)

- d7be395 pushed to github + origin main and deployed to Atlas.
- Pre-deploy backup: backup-pre-appt-drivers-20261231-111529.sql.gpg (encrypted, 600, decrypt check 25 tables).
- Verified: public healthz 200; alembic 0ed915d66d65 (head); api/mcp/db running; MCP without token 401;
  api logs 0 errors; backup-db.sh 775; week view run read-only on live data loads a week with an appointment.
- Live had nothing in the next 7 days at deploy time, so Schedule was not failing at that moment.
- NOT done: iOS 1.9 not uploaded (1.8 still opens a blank form when tapping an appointment); live web not
  clicked through while signed in.
- Next step: bump to 1.9 and run ios/scripts/testflight.sh.
