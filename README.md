# family-hub

Self-hosted family care-coordination app. Runs under `/opt/stacks/family-hub/` on atlas,
reachable only over Tailscale (`*.tail8d54ec.ts.net`).

## Bring it up

```bash
cp .env.example .env        # then edit secrets (SESSION_SECRET, passwords, MCP_TOKEN)
docker compose up -d --build
docker compose exec api python -m app.seed   # creates admin + Dad/Mom (idempotent)
```

The API will not start while `SESSION_SECRET` is a placeholder or shorter than 32 characters, and
the seed will not create the admin with an empty or placeholder `ADMIN_PASSWORD`.

App: `http://<atlas-tailscale-ip>:8080` · MCP: `http://<atlas-tailscale-ip>:8765`

## Accounts

The admin is bootstrapped from `ADMIN_USERNAME`/`ADMIN_PASSWORD` in `.env`. Create family and
parent accounts from the admin UI (added in v1 core). Roles: `admin` / `family` / `parent`.

Sign-in and limits:
- **Sign out** ends that account's sessions on every device. The iOS app signs itself back in with its
  saved password; a web browser on the same account goes back to the login screen.
- **Wrong passwords**: after 5 misses for one username from one address, that address waits (1 s, doubling,
  up to 5 min) before it can try again. Other addresses are unaffected. A Cloudflare rate-limit rule on
  `/api/auth/login` is still worth adding at the edge.
- **iOS app** accepts only an `https://` server address (default `https://atlas.tail8d54ec.ts.net`).
- **Uploads**: request bodies over 20 MB are refused, and wound photos stop at 20 GB in total (HTTP 507).

## Deploy (automatic, from GitHub)

Code flows **here → GitHub → atlas**. Atlas checks GitHub every 5 minutes and, when `main` has a new
commit, copies the code into `/opt/stacks/family-hub/` (never touching `.env` or backups), runs
`docker compose up -d --build`, and waits for `/healthz`. Database migrations apply on API start.

One-time install, on atlas (no keys or secrets needed; the repository is public):

```bash
curl -fsSL https://raw.githubusercontent.com/mblanke/family-care/main/scripts/atlas-autodeploy/install.sh | sudo bash
```

- Watch it: `journalctl -u family-hub-update -f`
- Deploy right now: `sudo family-hub-update --force`
- Settings (stack directory, branch): `/etc/default/family-hub-update`
- Turn off: `sudo systemctl disable --now family-hub-update.timer`

Optional push-based alternative: `.github/workflows/deploy-atlas.yml` deploys over the tailnet from
GitHub Actions once repo secrets `TS_AUTHKEY`, `ATLAS_SSH_KEY` and `ATLAS_USER` exist; until then it
skips with a notice.

## Data & backup

All data is in the Postgres `pgdata` named volume.

**Nightly backup (Atlas).** `family-hub-backup.timer` runs `scripts/atlas-backup/backup-db.sh` at about
03:45. It writes a verified custom-format dump, encrypted with GPG to a backup-only public key, to the NAS
at `/mnt/media/Backups/family-hub/` (`familyhub-*.dump.gpg`) and keeps 14 days. It refuses to run if the NAS isn't mounted. Check it with
`journalctl -u family-hub-backup -n 5` (each good run logs `ok ... tables=24 users=N`). A failed run
pages the ntfy `nsm-alerts` topic through Atlas's shared `ntfy-failure@` unit, with the last log lines.
Install or reinstall after a deploy (the script itself arrives with the code):
```bash
cd /opt/stacks/family-hub/scripts/atlas-backup
sudo install -m 644 family-hub-backup.service family-hub-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now family-hub-backup.timer
```
**Backup key.** The NAS holds only encrypted files. The key lives on Atlas in
`~soadmin/.config/family-hub-backup/` (`backup-key.pub.asc` encrypts; `gnupg/` holds the private key) and a
copy of the private key is on the Mac at `~/.config/family-hub-backup/backup-key.secret.asc`. Keep a third
copy in a password manager: without the private key the backups cannot be read. Never put it on the NAS.
To set up a new key: see the 2026-12-13 "encrypted backups" entry in `AGENT_LOG.md`.

**Restore** a dump (this replaces the live data, so take a fresh dump first):
```bash
GNUPGHOME=~/.config/family-hub-backup/gnupg gpg --decrypt /mnt/media/Backups/family-hub/familyhub-YYYYMMDD-HHMMSS.dump.gpg \
  | docker compose exec -T db sh -c 'cat > /tmp/r.dump'
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner /tmp/r.dump'
```

**One-off dump** before a risky change (on Atlas, encrypted with the same backup key, never plaintext):
```bash
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  | gpg --batch --trust-model always --recipient-file ~/.config/family-hub-backup/backup-key.pub.asc \
      --encrypt -o backup-pre-$(date +%Y%m%d-%H%M%S).sql.gpg
```
Read it back with `GNUPGHOME=~/.config/family-hub-backup/gnupg gpg --decrypt backup-pre-....sql.gpg`.

## Install on each iPad (verify manually)

Open the Tailscale URL in Safari → Share → Add to Home Screen. Opens full-screen (PWA).

> **Manual step:** This requires an iPad with Safari and access to the Tailscale network.
> Verify: (1) open `http://<atlas-tailscale-ip>:8080` in Safari, (2) tap Share → Add to Home Screen,
> (3) confirm the app opens standalone (no browser chrome) from the home screen icon.

## Login smoke test (verify manually in browser)

> **Manual step:** Open `http://<atlas-tailscale-ip>:8080` in a browser, log in as admin,
> toggle font size (page text should grow and persist after reload), confirm
> `APP_DISPLAY_NAME` (default: "Family Hub") shows in the header.

## v1 features

Today screen (default), shared schedule with ride flags + the monthly Bank-bills routine,
a driver roll-up, to-do and grocery (Costco/Grocery/All) lists parents manage themselves,
and birthday reminders. Parent accounts get a simplified Today-first layout; admin/family
add and edit (admin add/edit works on iPhone width too).

### Screens and capabilities

| Screen | Who sees it | Notes |
|---|---|---|
| **Today** | everyone | Appointments today (with ride badge and person chip), open to-dos, upcoming birthdays (within 14 days) |
| **Schedule** | admin + family | Week view with ride-flag badge; admin also gets month view |
| **Driver roll-up** | admin + family | "What am I driving this week" — appointments needing a ride |
| **To-do** | everyone | Parents add/check/delete; big visual confirmation banner (~6s) |
| **Grocery** | everyone | Costco / Grocery store / All toggle; qty stepper; "Remove checked items" |
| **Birthdays** | admin + family | Add/edit upcoming birthdays; surfaced on Today |
| **Accounts** | admin only | Create family + parent accounts; not visible to family/parent |

### Role table

| Role | Layout | Can do |
|---|---|---|
| `admin` | Full nav (Today + Schedule + month + Accounts) | Everything |
| `family` | Full nav minus Accounts | Add/edit appointments, birthdays; manage to-dos + grocery |
| `parent` | Today-first, no nav bar | Manage to-dos + grocery only |

### Manual verification steps

> The steps below require an iPad/browser on the Tailscale network and cannot be automated.

- **Parent login** — lands on Today with no navigation; sees Cardiology (ride badge) and upcoming birthday.
- **Parent to-do/grocery** — add/check/delete a to-do and grocery item; big visual confirmation banner appears and stays ~6s; checked grocery items drop to the bottom; cannot see Schedule/Accounts/month.
- **Grocery filters** — Costco | Grocery | All toggle filters correctly; qty stepper works.
- **Family login** — can add an appointment + birthday; cannot open Accounts (403 / hidden).
- **Admin login** — Schedule shows driver roll-up; month view visible; can create family/parent accounts.
- **Font toggle** — enlarges text and persists after reload (stored per user).
- **PWA** — Add to iPad home screen (Safari Share → Add to Home Screen) → opens standalone full-screen.

## Look and feel

The frontend uses a "liquid metal" material system built for older readers: a platinum ground, glass cards,
chrome secondary controls and deep-teal metal primary buttons. Tokens live in `frontend/tailwind.config.ts`;
the materials (`.ground`, `.glass`, `.chrome`, `.btn-primary`, `.btn-confirm`, `.btn-danger`, `.field`,
`.dialog`) are in `frontend/src/index.css`. Headings use Sora and body text uses Atkinson Hyperlegible, both
self-hosted via `@fontsource` so nothing depends on Google Fonts over Tailscale. Icons are an inline SVG set
in `frontend/src/components/icons.tsx` (no emoji). Every tap target is at least 64 px; nothing is smaller than
20 px text in normal mode, and the "Larger text" toggle scales the whole page by 40 percent.

## v1.1 — care tracking

Per-person medication record with an append-only change history (admin maintains the regimen;
family and parents view only) and a blood-pressure log with an optional doctor-entered target and
a neutral two-line trend chart. These are records to share with a clinician — the app gives no
medical advice and never decides what is "normal".

The BP screen includes a **Print / Save PDF** link that opens a plain HTML summary of recent
readings (including the attributed doctor target if set) in a new tab, ready for browser Print →
Save as PDF to hand to a clinician.

## Claude remote-control (MCP)

The `mcp` service exposes family-hub to the Claude app over Tailscale (streamable HTTP, port 8765),
protected by `MCP_TOKEN` (it refuses to start if the token is a placeholder or under 32 characters). Add it in the Claude app as an MCP server:
`http://<atlas-tailscale-ip>:8765` with the bearer token from your `.env`.

It operates at **admin scope** and is a thin wrapper over the same service layer as the web app —
no duplicated logic. It can read today/week/lists/meds/BP and add appointments, to-dos, grocery
items, birthdays, and BP readings directly. Destructive actions (cancel an appointment, clear
checked grocery items, log a medication change) **require an explicit confirmation** before they
run. The MCP server never manages accounts or roles and never computes or suggests medication doses
— account/permission changes and structured dose edits stay in the web UI, done by a human.

> **Security:** `MCP_TOKEN` must be set in `.env`; the container always passes it at startup.
> The service listens on `TAILSCALE_BIND` (docker-compose.yml) so it is never publicly reachable.
> An unauthenticated or incorrectly-tokened request is rejected with 401.

## Python dependencies

The api and mcp images install `backend/requirements.lock`: exact versions with hashes, first pinned
to what Atlas ran on 2026-12-13. Changing `backend/pyproject.toml` does nothing until the lock is
regenerated; the command is in the lockfile's header.

## Migrations

Schema changes ship as Alembic migrations and run automatically on `api` container start
(`alembic upgrade head`). To add one:
```bash
docker compose exec api alembic revision --autogenerate -m "msg"
```

## Medication-label scan (optional, admin-only)

On the admin Medications screen, "Scan a label" photographs a pharmacy label and pre-fills the
medication form via your `llm-router` hosted vision model (set `LLM_ROUTER_URL`, `LLM_ROUTER_TOKEN`,
`LLM_ROUTER_VISION_MODEL` in `.env`). The scan only transcribes text — it never saves, computes, or
interprets anything; you review and confirm every field, and the normal add path does the write.
Manual entry always works, with or without the router configured.

> **Manual verification required:** Point the scan at a real pharmacy label with a configured
> llm-router and verify on the iPad. The automated tests use a fake extractor and never hit the
> network; the real router contract is verified in production only.

### Backup: medication photos

If "Keep the photo with this medication" is used, images live in the `medphotos` Docker volume
(`/data/med-photos`). Back it up alongside the database:
```bash
docker run --rm -v family-hub_medphotos:/v -v "$PWD":/out alpine tar czf /out/medphotos-$(date +%F).tgz -C /v .
```
(Note the volume name may be prefixed by the compose project name; adjust if needed.)

## Care log, hospital stays and the staff summary

Added for hospital admissions (native iOS app first; web screens to follow).

- **Care log** — the existing per-person notes gain a `kind` (`note`, `update`, `question`, `fall`,
  `discharge`), an optional `staff_name` and `occurred_at`. Questions and discharge items can be
  checked off (`POST /api/notes/{id}/resolve`).
- **Hospital stays** — `GET/POST /api/people/{pid}/stays`, `PUT /api/stays/{id}`. A stay with no
  discharge date means the person is in hospital now; the care feed shows it, plus a count of
  unanswered questions.
- **Profile** — date of birth, allergies, conditions, mobility notes on each person
  (`PUT /api/people/{pid}/profile`).
- **Summary** — `GET /api/people/{pid}/summary` gathers profile, current stay, active medications,
  30 days of medication changes, the last five BP readings, 90 days of falls, open questions and
  the relevant contacts into one page to show staff.

Same clinical boundary as the rest of the app: it records and displays what was entered and never
computes, suggests or interprets. Migration `c9d0e1f2a3b4` is additive.

## Text size and wound log

- **Text size** — every account has a size setting: Compact (standard sizes; default for
  admin/family), Standard (the large accessible layout; default for parents) or Large. One tap on
  the "Aa" button in the header steps through them. On iOS the app also enlarges itself when the
  system text size is set to xxLarge or an accessibility size.
- **Wound log** — per wound: dated entries with photos, length × width, wound bed, drainage,
  surrounding skin, pain, temperature, glucose, dressing and a tick-list of warning signs, plus
  a printable report for the clinic. Admin and family log; on the web a parent can view their own
  (the iOS parent layout has no wound tab yet). It is a record: the app never grades a wound or
  reads a photo. The only advice-like wording is the fixed text shown when someone ticks a warning
  sign (see the 2026-11-20 amendment in `docs/superpowers/plans/2026-06-22-family-hub-overview.md`).
- **Date of birth, allergies, conditions** — on iOS: More → Summary for staff → "Edit birth date,
  allergies, conditions". The web has no profile screen yet (`family-hub#106`).

### Backup: wound photos

Wound photos live in the `woundphotos` Docker volume (`/data/wound-photos`) and are never sent
to any model or outside service. Back them up alongside the database:
```bash
docker run --rm -v family-hub_woundphotos:/v -v "$PWD":/out alpine tar czf /out/woundphotos-$(date +%F).tgz -C /v .
```
