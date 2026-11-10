# Per-person Notes + Today Reminders — Design

**Date:** 2026-06-24 (Rev 2 — adds Bills + Med pack pickup; drops the time-of-day med banner)
**Branch:** `ui/modernize-2026`
**Scope:** Per-person Notes + a family of **recurring reminders on Today** (appointments, new notes, bills, medication pack pickups), plus polish woven into the surfaces they touch. Approach A — features-first, polish only where we build.

## Goal

Add these capabilities to the Family-Hub app without disturbing the clinical boundaries or the elderly-first UX:

1. **Per-person Notes** — short notes attached to a person. Both parents and admin can post; each note shows author + time; the author or an admin can delete. A "new notes" nudge appears on Today.
2. **Today reminders** — a consistent recurring-reminder surface:
   - **Appointment countdown** — time-aware ("in 35 min" / "overdue"), client-side, with color-paired urgency.
   - **New-notes nudge** — count of notes added in the last 24h.
   - **Bills due-soon** — admin-managed recurring bills (monthly with a due-day or day-range; annual with a month/day); Today lists bills due within **7 days**.
   - **Med pack pickup** — per-person pickup cadence (weekly / biweekly / monthly) + a next-pickup date; Today shows pickups due within **3 days** with a **"Picked up"** action that rolls the date forward by the cadence.

   In-app only (no push); structured so push could be layered on later.

> **Domain note (Rev 2):** real workflow learned from the family's records — the two care recipients receive pharmacy **compliance blister-packs** (one monthly, one biweekly), so the valuable medication reminder is a **pack-pickup heads-up**, not a time-of-day dose banner. Bills recur monthly/annually on known days. Both fit one shared shape: *a recurring date + a "due soon" window + an acknowledge action that rolls the date forward.*

## Non-goals

- No web push / notifications infrastructure this round.
- No medication "taken" / adherence tracking, **and no dose/regimen transcription from photos** — medication detail enters only through the existing scan → review → confirm flow.
- **No passive time-of-day med banner** (Rev 2: dropped — it needs the full regimen entered, which is out of scope; the pack-pickup reminder is the real need).
- No renaming people or seeding real appointments this round (people/data left as-is).
- No global polish sweep — polish is limited to surfaces these features touch (Today, nav, new screens). A broader sweep is a separate future spec.
- No threaded replies / read-state on notes.
- No demo-mode stubs for the new endpoints (out of scope by choice).
- Bill amounts are out of scope (the source records only due dates) — name + due day(s) only.

## Constraints honored

- **Single shared service layer** (`backend/app/services/*`) used by both REST routers and MCP tools — no duplicated logic.
- **ORM-level defaults**, no `server_default` (project-wide convention; consistent with Contacts).
- **Clinical boundaries**: meds remain read-only regimen data; the banner writes nothing and does no dose math.
- **Bright Care tokens / a11y**: 60px touch targets, font-scale safe, person color always paired with the name, established motion primitives.
- Test bar maintained: backend / frontend / mcpserver suites stay green, 0 warnings.

---

## Feature 1 — Per-person Notes

### Data model

`backend/app/models/note.py` — `Note`:

| column | type | notes |
|---|---|---|
| `id` | int PK | |
| `person_id` | int, FK `people.id`, **not null** | who the note is **about** |
| `author_user_id` | int, FK `users.id`, **not null** | who **wrote** it |
| `body` | str (text), not null | |
| `created_at` | datetime, not null | ORM-level default, following the `MedicationChange.recorded_at` convention (no `server_default`) |

Keeping `person_id` (subject) and `author_user_id` (author) distinct is what lets the delete rule be "author **or** admin" cleanly.

### Schema — `backend/app/schemas/note.py`

- `NoteIn { body: str }`
- `NoteOut { id, person_id, author_user_id, author_name, body, created_at }` — `author_name` resolved in the service so the UI needs no second lookup.

### Service — `backend/app/services/notes.py`

- `list_for_person(db, person_id) -> list[Note]` — newest-first.
- `create(db, person_id, author, body) -> Note` — **validates input**: trims `body`, rejects empty/whitespace-only (→ 422 at the router), caps length at 2000 chars. Guard lives in the service so both REST and MCP enforce it.
- `delete(db, note_id, requester) -> result` — succeeds if requester is the author or an admin; signals not-found vs forbidden so the router can map status codes.

### Router — `backend/app/routers/notes.py`

Prefix `/api/people/{person_id}/notes` (mirrors the existing `/api/people/{personId}/medications` nesting). Registered in `main.py`.

- `GET ""` — any logged-in user (`current_user`). Returns notes for the person, newest-first.
- `POST ""` — any logged-in user; `author = current_user`. Body `NoteIn`.
- `DELETE "/{note_id}"` — author or admin only; 403 otherwise, 404 if missing. Custom check using `current_user` (role alone can't express "your own note").

### Migration

New `notes` table, chained onto current head `636c8194274e`.

### Frontend

- **`screens/Notes.tsx`** — reuses `usePersonPicker()` (same Mom/Dad switch as Meds/BP). Newest-first list of note cards (author name, relative time, body); add form (textarea + Post); delete button visible only on the viewer's own notes, or for admins. Wired through `useApiMutation` + `ErrorBanner`/`toast` so failures surface and input is preserved. `EmptyState` + `Skeleton` for empty/loading.
- **`api/types.ts`** — `Note` interface.
- **`api/hooks.ts`** — `keys.notes(personId)`, a list query hook, and post/delete mutation hooks.
- **Navigation** — add a **Notes** tab (icon `NotebookPen`) to both:
  - parent bar (`ParentLayout.tsx`): Today / To-do / Grocery / Meds / BP / Contacts / **Notes** (6 → 7 tabs)
  - admin nav (`AdminLayout.tsx`)
  - Verify the 7-tab parent bar still meets the 60px touch-target rule at the `text-large` scale.

### MCP tools

Since the MCP server reuses the service layer, expose two thin tools in `mcpserver/` over `services/notes.py` (no logic duplication):
- `list_notes(person)` — newest-first notes for a person.
- `add_note(person, body)` — posts a note. Same validation as REST (empty/length) via the shared service. **Author attribution:** MCP authenticates via a static token, not a user session, and `author_user_id` is not-null — so MCP-authored notes are attributed to a configured account (reuse the existing admin/owner user id the MCP server already operates as; the plan confirms which). No schema change to make the column nullable.

This lets a note be dropped remotely from an assistant. Tests added to `mcpserver/tests/` (run from repo root per the project convention).

---

## Feature 2 — Today reminders

### Appointment countdown (client-side)

The existing "Next up" card gains a relative line derived from `appt.start`:
- "in 35 min" / "starting now" / "20 min ago".
- Subtle urgency treatment (amber `--highlight`) within 60 minutes — **always paired with the countdown text/icon, never color alone** (project a11y rule).
- A `useNow()` hook ticks once a minute and on tab re-focus, so the countdown stays live without per-render thrash.

No backend change — the browser already has `start`.

### Notes nudge

A small count on Today ("3 new notes"), where *new* = notes created in the last 24h (stateless — no read-tracking). Tapping jumps to the Notes tab. Sourced server-side via `today_reminders` → `new_notes_count` (created in the last 24h, UTC cutoff to match stored timestamps), so Today makes no extra round-trip and the per-person endpoints stay unchanged.

### Server wiring for all reminders

The `/today` route stays as-is for `today_rollup`; a sibling helper `today_reminders(db, *, now, today)` returns `{ new_notes_count, bills_due, med_pickups_due }`, merged into the `TodayOut` response. (`today_rollup`'s signature is unchanged, so the MCP `get_today` tool needs no edit.) `now` is the naive-local datetime; the notes cutoff uses UTC internally.

---

## Feature 3 — Bills (recurring due-date reminders)

### Data model — `backend/app/models/bill.py`

| column | type | notes |
|---|---|---|
| `id` | int PK | |
| `name` | str | e.g. "Hydro" |
| `holder` | str \| None | optional ("Eric", "Dad", null = shared) |
| `cadence` | str | `"monthly"` or `"annual"` |
| `month` | int \| None | 1–12, required for annual |
| `due_day_start` | int | 1–31 |
| `due_day_end` | int \| None | for ranges (e.g. Enbridge 15–19); null = single day |
| `active` | bool | default True |

### Service — `backend/app/services/bills.py`

- `list_bills(db)`, `create/update/delete`.
- `next_due(bill, today) -> date` — the next occurrence of `due_day_start`: for **monthly**, this month if `due_day_start >= today.day` else next month (day clamped to month length); for **annual**, next `(month, due_day_start)` ≥ today. Range end is display-only.
- `due_soon(db, *, today, within_days=7) -> list[dict]` — bills whose `next_due` is within the window, shaped `{ name, holder, next_due, day_label }` where `day_label` is `"15th–19th"` for ranges else `"16th"`.

### REST — `backend/app/routers/bills.py`

`/api/bills` — `GET` (any authenticated), `POST`/`PUT`/`DELETE` (admin). Validates `cadence`/day ranges (422). Registered in `main.py`.

### Frontend

- New admin **Bills** screen (`screens/Bills.tsx`) — list + add/edit/delete form (name, holder, cadence, month for annual, due-day start/end). Admin-only tab in `AdminLayout`.
- Today **bills nudge** — lists `bills_due` ("Hydro · 20th–23rd", "Mastercard · 3rd"); informational (no action). Visible to all roles.

---

## Feature 4 — Med pack pickup (per-person recurring pickup)

### Data model — `backend/app/models/med_pickup.py`

| column | type | notes |
|---|---|---|
| `id` | int PK | |
| `person_id` | int FK people, **unique** | one schedule per person |
| `cadence` | str | `"weekly"` / `"biweekly"` / `"monthly"` |
| `next_pickup` | date | the upcoming pickup date |
| `active` | bool | default True |

### Service — `backend/app/services/med_pickups.py`

- `get_for_person(db, person_id)`, `list_all(db)`.
- `upsert(db, *, person_id, cadence, next_pickup)` — create or update the single schedule for a person.
- `mark_picked_up(db, person_id) -> MedPickup | None` — rolls `next_pickup` forward by cadence (+7 / +14 / +1 month, day clamped).
- `due_soon(db, *, today, within_days=3) -> list[dict]` — `{ person_id, person_name, next_pickup }` for schedules due within the window.

### REST — `backend/app/routers/med_pickups.py`

- `GET /api/med-pickups` (any authenticated) — all schedules.
- `PUT /api/people/{pid}/med-pickup` (admin) — set cadence + next date (`upsert`).
- `POST /api/people/{pid}/med-pickup/done` (admin) — `mark_picked_up`.

Registered in `main.py`. (MCP optional, not in this round.)

### Frontend

- Pickup schedule is managed **inside the admin Medications screen** (it already uses `usePersonPicker`) — a "Pack pickup" card per person: cadence select + next-date input + Save. No new tab.
- Today **pickup nudge** — for each `med_pickups_due`: "Pick up {Person}'s meds · {date}" with a **"Picked up"** button (admin only) that calls `…/done` and invalidates `today`. Lead time 3 days.

---

## Polish (woven into touched surfaces only)

- **Today** — re-balance hierarchy now that it carries a countdown, a notes nudge, a bills nudge, and pickup nudges; new cards use `staggerContainer`/`fadeUpItem`.
- **Nav** — re-check touch-target width / label legibility with the 7th parent tab (Notes) at `text-large`; admin gains Notes + Bills tabs.
- **New screens** — same `EmptyState` / `Skeleton` / error-toast maturity as established screens.
- **Person picker** — Meds / BP / Notes present `usePersonPicker` identically.

---

## Testing

Matching the existing bar (0 warnings):

**Backend**
- `notes` service + router: newest-first ordering; POST stamps author; person scoping; DELETE permission — author ✓, admin ✓, other user → 403; missing → 404; validation (empty/whitespace → 422, over-length → 422, trimmed).
- **MCP** (`mcpserver/tests/`): `list_notes` newest-first; `add_note` posts via the shared service with the configured author + same validation.
- `bills` service: `next_due` for monthly (this-month vs next-month, day clamp), annual (month/day, year roll); `due_soon` window; `day_label` range vs single.
- `med_pickups` service: `upsert` (create + update single-per-person); `mark_picked_up` rolls +7/+14/+1mo; `due_soon` 3-day window.
- `today_reminders`: `new_notes_count` 24h UTC cutoff; `bills_due` within 7 days; `med_pickups_due` within 3 days.
- `/today` API: response includes `new_notes_count`, `bills_due`, `med_pickups_due`.

**Frontend**
- `Notes.test.tsx`: renders a person's notes; posts; delete only on own notes (admin sees all).
- `Bills.test.tsx`: renders bills; admin add form present, hidden for non-admin.
- `Today.test.tsx`: appointment countdown text; notes/bills/pickup nudges show when present & hidden when empty; "Picked up" button visible to admin only.
- `format.test.ts`: `formatCountdown` cases.

**Migration**
- `alembic upgrade head` chains cleanly through notes → bills → med_pickups.

---

## Build sequence (for the implementation plan)

1. **Notes backend** (model → schema → service incl. validation → router → migration) + tests.
2. **Notes MCP tools** (`list_notes` / `add_note`) + tests.
3. **Bills backend** (model → service → migration → schema/router) + tests.
4. **Med pickup backend** (model → service → migration → schema/router) + tests.
5. **Reminders rollup** (`today_reminders` → `new_notes_count` + `bills_due` + `med_pickups_due`; extend `TodayOut`; merge in `/today`) + tests.
6. **Notes frontend** (types/hooks → screen → nav tab on both shells) + tests.
7. **Bills frontend** (types/hooks → admin screen → admin nav tab) + tests.
8. **Med pickup frontend** (types/hooks → schedule card in admin Medications screen).
9. **Today frontend** (`useNow` + `formatCountdown` + countdown + notes/bills/pickup nudges incl. admin "Picked up") + tests.
10. **Full-suite verification** (backend + mcpserver + frontend + migration chain) and a11y spot-check at `text-large`.
11. **Deploy** to atlas (clean-deploy; api rebuild runs `alembic upgrade head` → creates the new tables).
