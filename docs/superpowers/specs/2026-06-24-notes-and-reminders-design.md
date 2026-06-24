# Per-person Notes + Today Reminders — Design

**Date:** 2026-06-24
**Branch:** `ui/modernize-2026`
**Scope:** Two features (per-person Notes, in-app Today reminders) plus polish woven into the surfaces they touch. Approach A — features-first, polish only where we build.

## Goal

Add two capabilities to the Family-Hub app without disturbing the clinical boundaries or the elderly-first UX:

1. **Per-person Notes** — short notes attached to a person (Mom/Dad). Both parents and admin can post; each note shows author + time; the author or an admin can delete. A "new notes" nudge appears on Today.
2. **In-app reminders on Today** — time-aware appointment countdowns and a passive, time-of-day medication banner. In-app only (no push); structured so push could be layered on later.

## Non-goals

- No web push / notifications infrastructure this round.
- No medication "taken" tracking / adherence log (explicitly deferred). The med banner is informational only.
- No global polish sweep — polish is limited to surfaces these features touch (Today, nav, the new Notes screen). A broader sweep is a separate future spec.
- No threaded replies / read-state on notes.
- No demo-mode stubs for the new endpoints (out of scope by choice) — the shareable preview will not exercise Notes/reminders this round.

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

### Medication banner (server-driven)

Extend `services/today.py`:
- `today_rollup(db, today)` → `today_rollup(db, now)`.
- Compute `current_med_slot` from `now`: morning `< 12:00`, noon `12:00–15:59`, evening `16:00–19:59`, bedtime `≥ 20:00` (reusing `MED_SLOTS`).
- Add `due_meds`: active, non-PRN meds in that slot across all people, shaped `[{ person_id, person_name, name, dose }]`. New helper in `services/medications.py` (service layer, reused).

Schema (`schemas/today.py`): `TodayData` gains `current_med_slot: str`, `due_meds: list[DueMed]`, and `new_notes_count: int` (see Notes nudge below). The `today` router passes `now`.

Frontend (`screens/Today.tsx`): a passive card titled by slot ("Morning meds") listing `due_meds`, shown only when non-empty. No buttons, no state — honors the no-taken-tracking decision.

> **Operational note:** `current_med_slot` is computed from the server's local `now`. Slot boundaries are only correct if the deployment's clock (atlas) is set to the household timezone. The plan should verify atlas's TZ; only introduce an app-timezone config if it is not already local. No config built preemptively.

### Notes nudge

A small count on Today ("3 new notes"), where *new* = notes created in the last 24h (stateless — no read-tracking). Tapping jumps to the Notes tab. Sourced server-side: `today_rollup` gains `new_notes_count` (count of notes created in the last 24h across all people), so Today makes no extra round-trip and the per-person endpoints stay unchanged.

---

## Polish (woven into touched surfaces only)

- **Today** — re-balance hierarchy now that it carries a countdown, med banner, and notes nudge; new cards use `staggerContainer`/`fadeUpItem`.
- **Nav** — re-check touch-target width and label legibility with the 7th parent tab at `text-large`.
- **Notes screen** — same `EmptyState` / `Skeleton` / `ErrorBanner` maturity as the established screens.
- **Person picker** — confirm Meds / BP / Notes present `usePersonPicker` identically.

---

## Testing

Matching the existing bar (0 warnings):

**Backend**
- `notes` service + router: newest-first ordering; POST stamps author; person scoping; DELETE permission — author ✓, admin ✓, other user → 403; missing → 404.
- `notes` validation: empty/whitespace body → 422; over-length body → 422; body is trimmed.
- **MCP** (`mcpserver/tests/`): `list_notes` returns newest-first; `add_note` posts via the shared service with the configured author and enforces the same validation.
- `today_rollup`: slot boundaries (11:59 → morning, 12:00 → noon, 15:59 → noon, 16:00 → evening, 20:00 → bedtime); `due_meds` excludes PRN and inactive meds; `new_notes_count` counts only notes from the last 24h.

**Frontend**
- `Notes.test.tsx`: renders a person's notes; posts a note; delete button shows only on own notes.
- `Today`: countdown string formatting; med banner shows when due / hidden when empty; notes nudge count.

**Migration**
- `alembic upgrade head` chains cleanly to the new revision.

---

## Build sequence (for the implementation plan)

1. Notes backend (model → schema → service incl. validation → router → migration) + tests.
2. Notes MCP tools (`list_notes` / `add_note` over the shared service) + tests.
3. Notes frontend (types/hooks → screen → nav tab) + tests.
4. Reminders backend (`today_rollup(now)` + `due_meds` helper + `new_notes_count` + schema; verify atlas TZ) + tests.
5. Reminders frontend (`useNow` + countdown w/ color-paired urgency + med banner) + tests.
6. Notes nudge on Today + woven polish pass on touched surfaces.
7. Full-suite verification (backend + frontend + mcpserver + migration) and a11y spot-check at `text-large`.
