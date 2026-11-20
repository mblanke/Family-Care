# family-hub REST contract (as consumed by the iOS app)

Audited from `backend/app/routers/*` + `backend/app/schemas/*` (July 2026).
Everything is JSON under `/api/*` unless noted. **No trailing slashes** — they fall
through to the SPA catch-all and return HTML 200. Unknown non-`/api` paths also
return HTML 200, never a JSON 404.

## Auth
- `POST /api/auth/login {username, password}` → `{user}` + `Set-Cookie: fh_session`
  (signed, 30-day, no Secure flag, SameSite=Lax; no CSRF anywhere)
- `POST /api/auth/logout` → `{ok}`
- `GET /api/auth/me` → `{user, app_display_name}`
- `PUT /api/auth/me/font-scale {font_scale: "compact"|"normal"|"large"}` → `{ok}` (422 otherwise). New admin/family accounts default to `compact`, parents to `normal`.
- Errors: 401 `{"detail":"Not authenticated"}`, 403 `{"detail":"Forbidden"}`, 422 pydantic

Roles: `admin | family | parent`. Server enforces per route; UI gating is cosmetic.

## Datetime convention
All datetimes are **naive ISO strings rendered verbatim** (`frontend/src/lib/format.ts`).
Appointments are local wall-clock end-to-end. Server-generated stamps (BP `taken_at`,
history `recorded_at`) are naive UTC — a web quirk mirrored, not fixed.

## Endpoints by screen
| Screen | Endpoints |
|---|---|
| Today | `GET /api/today` → `{appointments, rides_today, open_todos, upcoming_birthdays}` (birthdays ≤14d) |
| Schedule | `GET /api/week?start=` → `{week_start, days[7], driver_runs}` |
| Month | `GET /api/appointments?start=&end=` (both required) → `[Occurrence]` |
| Appointments | `POST /api/appointments` (AppointmentIn), `PUT /api/appointments/{id}`, `POST /api/appointments/{id}/cancel` (soft; no DELETE, no single-GET). Monthly recurrence expands server-side; occurrences carry `appointment_id`, repeated for recurring | admin+family |
| To-do | `GET/POST /api/todos`, `PUT /api/todos/{id}`, `POST /api/todos/{id}/done {done}`, `DELETE /api/todos/{id}` | any role |
| Grocery | `GET /api/grocery?store=`, `POST /api/grocery {name, store, qty}`, `POST .../{id}/check {checked}`, `POST .../{id}/qty {qty}` (floors at 1), `PUT .../{id} {name}`, `DELETE .../{id}`, `POST /api/grocery/clear-checked` → `{removed}`. Item store: `costco|grocery|either`; filter uses `all` (unfiltered) | any role |
| Birthdays | `GET /api/birthdays`, `GET /api/birthdays/upcoming?within=`, `POST /api/birthdays {name, month, day, year?}`, `DELETE .../{id}` (no PUT — edit = delete+re-add) | write: admin+family |
| People | `GET /api/people` → `[{id, name, slug, color}]` (read-only) |
| Medications | `GET /api/people/{pid}/medications` → `{regimen, history}`; `POST` same path (MedIn, incl. `scan_id`/`keep_photo`); `POST /api/medications/{mid}/dose {new_dose, reason?}`; `POST /api/medications/{mid}/stop {reason?}`; `POST /api/people/{pid}/medications/note {summary}`. History is append-only; dose is free text, never interpreted | write: admin only |
| Label scan | `POST /api/people/{pid}/medications/scan` — multipart, field **`file`** → `{scan_id, candidates[{name, dose, slot, prescriber}]}`. Writes nothing; unavailable scanner surfaces as raw **500** | admin only |
| BP | `GET /api/people/{pid}/bp?days=` (0=all) → `{readings, target?}`; `POST` same path (BpIn) — any role; `PUT /api/people/{pid}/bp/target` (upsert) — admin. `status` per reading only when target set: `within|above|below`, purely factual |
| BP export | `GET /api/people/{pid}/bp/export?days=` returns **HTML**, not JSON — the app renders its own PDF from `/bp` instead |
| Accounts | `GET/POST /api/accounts`, `POST /api/accounts/{id}/deactivate`. No delete, password change, or reactivate. Dup username → 409 | admin only |
| Contacts | `GET/POST /api/contacts`, `PUT/DELETE /api/contacts/{id}`. Roles: `doctor|paramedics|occupational_therapist|pharmacist|other`; `is_emergency` pins to top | write: admin+family |
| Health | `GET /healthz` → `{status}` (no auth) |
| Care log | `GET /api/people/{pid}/notes?kind=` → `[Note]`; `POST` same path `{body, kind, staff_name?, occurred_at?}`; `POST /api/notes/{id}/resolve {resolved}` (questions and discharge items only, else 422); `DELETE /api/notes/{id}` (author or admin). `kind`: `note|update|question|fall|discharge` (default `note`). `created_at`/`resolved_at` are naive UTC; `occurred_at` is local wall-clock as entered | any role |
| Hospital stays | `GET /api/people/{pid}/stays` (newest first; `discharged_on: null` = in hospital now); `POST` same path (StayIn); `PUT /api/stays/{id}` (full replace; omit `discharged_on` to re-open) | write: admin+family |
| Profile | `PUT /api/people/{pid}/profile {date_of_birth?, allergies?, conditions?, mobility_notes?}` — full replace, empty clears. The same fields now ride on every `Person` | write: admin+family |
| Wound log | `GET /api/people/{pid}/wounds` → `[Wound]` (open first); `POST` same path `{site, laterality: left\|right\|na, first_noticed?, cause?, care_plan?}`; `GET /api/wounds/{wid}` → `{wound, entries[]}` (newest first); `PUT /api/wounds/{wid}` (same body + optional `status: open\|healed`; omitted = unchanged); `POST /api/wounds/{wid}/entries` (EntryIn: `recorded_at?` — send local wall-clock, server default is UTC — `source: caregiver\|clinic`, `length_cm`, `width_cm`, `depth_cm`, `tissue`, `drainage_amount`, `drainage_colour`, `odour`, `redness`, `redness_cm`, `warmth`, `swelling`, `maceration`, `pain` 0–10, `temp_c`, `glucose_mmol`, `dressing`, `offloading_worn`, `signs[]`, `clinician_note`, `note`; all optional, and null means "not recorded", never "no") → entry with computed `area_cm2`, `flags {level: none\|same_day\|emergency, message, reasons[]}` and `photos[{id, kind}]`. Entries are append-only (no PUT/DELETE). `GET /api/wounds/signs` → `[{key, label, level}]` drives the tick-list; unknown keys → 422 | read: any role (parent own person only, 403 otherwise); write: admin+family |
| Wound photos | `POST /api/wounds/entries/{eid}/photos?kind=closeup\|context` — multipart, field **`file`**; JPEG/PNG/WEBP by magic bytes (else **415**; HEIC is rejected), ≤15 MB (**413**), ≤6 per entry (**409**). `GET /api/wounds/photos/{id}` returns the **image bytes** (not JSON) behind the same cookie auth — use `APIClient.getData`. The app downsizes to 2048px before upload | as above |
| Wound export | `GET /api/wounds/{wid}/export` returns **HTML** for browser print; the app renders its own PDF from `/wounds/{wid}` instead | as read |
| Summary | `GET /api/people/{pid}/summary` → `{generated_at, person, current_stay, medications (active), medication_changes (30d), bp_readings (last 5), bp_target, falls (90d), open_questions, contacts (emergency + this person)}`. Facts only | any role |
| Care feed | `GET /api/care/feed` → `{nudges:[{key, kind, title, body, priority, person_id}]}`; kinds include `in_hospital`, `questions_open`, `meds_due`, `ride_tomorrow`, `bp_out_of_range`, `bp_stale`, `pickup_due`, `bill_due`, `note_unack`, `checkin_missing` | any role |

Contact roles are now `doctor|nurse|hospital_ward|social_worker|physiotherapist|occupational_therapist|pharmacist|paramedics|other`.
