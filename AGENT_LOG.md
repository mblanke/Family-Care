# Agent log

Handoff notes between machines (Windows, Mac, Atlas). Newest entry first. No secrets.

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
- iOS 26+ floating tab bar overlaps the bottom of long screens (seen on Medications); fix in Build B.
- Nothing pushed.
