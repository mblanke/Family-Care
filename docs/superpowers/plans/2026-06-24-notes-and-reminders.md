# Notes + Recurring Reminders + Real Data — Implementation Plan (v2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task (fresh subagent per task, review between). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add per-person **Notes** (+ MCP), **Bills** (recurring due dates), **Med pack pickup** (per-person cadence), and a unified **Today reminders** surface (appointment countdown + notes/bills/pickup nudges); then **replace all sample data with the family's real data**.

**Architecture:** Backend follows the existing model → service → migration → schema → router chain; the service layer is shared with MCP. All three recurring reminders share one shape (recurring date + due-soon window + acknowledge-rolls-forward). Frontend adds Notes + Bills screens, a pickup card on the admin Medications screen, and enriches Today. Reminders are merged into `/today` via a `today_reminders()` helper (so `today_rollup` and the MCP `get_today` tool are unchanged).

**Tech Stack:** FastAPI · SQLAlchemy 2.0 (Mapped/mapped_column) · Alembic · Pydantic v2 · FastMCP · React + TanStack Query + Tailwind/shadcn + framer-motion · Vitest · pytest.

## Global Constraints

- **Shared service layer** — routers + MCP call `app/services/*`; never duplicate logic.
- **ORM-level defaults, no `server_default`** (project convention).
- **Naive-UTC timestamps** via `datetime.now(UTC).replace(tzinfo=None)`.
- **App timezone** from `get_settings().app_timezone` (default `America/Toronto`, confirmed = atlas TZ). "Now/today" is naive-local; the notes 24h cutoff uses UTC.
- **Clinical boundary** — no dose math, no regimen transcription; meds enter only via the scan flow. The pickup reminder tracks only a date + cadence.
- **a11y / Bright Care** — 60px targets, font-scale safe; person color always paired with the name; urgency never color-alone; `EmptyState`/`Skeleton`/`useApiMutation` (toasts errors) like mature screens.
- **Note validation** — body trimmed, non-empty, ≤2000 chars; in the service (shared by REST + MCP).
- **Lead times** — bills due-soon = **7 days**; pickups due-soon = **3 days**.
- **Test bar** — backend / mcpserver / frontend suites green, 0 warnings.

**Commands (git-bash):**
- Backend tests: `cd backend && .venv/Scripts/python -m pytest tests/<file> -v`
- MCP tests: `PYTHONPATH=backend backend/.venv/Scripts/python -m pytest mcpserver/tests/<file> -v`
- Migration smoke: `cd backend && DATABASE_URL="sqlite+pysqlite:///./_m.db" .venv/Scripts/python -m alembic upgrade head && rm -f _m.db`
- Frontend test: `cd frontend && npm test -- <path>` · Build: `cd frontend && npm run build` · Typecheck: `cd frontend && npx tsc --noEmit`

**Migration chain (this plan adds three, in order):** `636c8194274e` (current head) → `a1b2c3d4e5f6` notes → `b2c3d4e5f6a1` bills → `c3d4e5f6a1b2` med_pickups.

---

## Task 1: Notes backend (model + service + migration)

**Files:** Create `backend/app/models/note.py`, `backend/app/services/notes.py`, `backend/migrations/versions/a1b2c3d4e5f6_notes_table.py`; Modify `backend/app/models/__init__.py`; Test `backend/tests/test_notes_service.py`.

**Interfaces — Produces:**
- `Note` (table `notes`), `MAX_NOTE_LEN = 2000`, `note._now()`
- `notes.NoteError(ValueError)`
- `notes.list_for_person(db, person_id) -> list[dict]` keys `id, person_id, author_user_id, author_name, body, created_at`; newest-first
- `notes.create(db, *, person_id, author_id, body) -> dict`
- `notes.delete(db, *, note_id, requester_id, requester_role) -> "deleted"|"not_found"|"forbidden"`
- `notes.count_recent(db, *, since: datetime) -> int`

- [ ] **Step 1 — failing tests** `backend/tests/test_notes_service.py`:

```python
from datetime import datetime, timedelta, UTC
from app.services import notes, people, auth
import pytest


def _seed(db):
    p = people.create_person(db, name="Mom", slug="mom", color="#a855f7")
    admin = auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    parent = auth.create_user(db, username="momuser", password="pw", display_name="Mom", role="parent")
    return p, admin, parent


def test_create_and_list_newest_first(db):
    p, admin, parent = _seed(db)
    notes.create(db, person_id=p.id, author_id=admin.id, body="First")
    notes.create(db, person_id=p.id, author_id=parent.id, body="Second")
    rows = notes.list_for_person(db, p.id)
    assert [r["body"] for r in rows] == ["Second", "First"]
    assert rows[0]["author_name"] == "Mom"


def test_create_trims_and_rejects_empty(db):
    p, admin, _ = _seed(db)
    assert notes.create(db, person_id=p.id, author_id=admin.id, body="  hi  ")["body"] == "hi"
    with pytest.raises(notes.NoteError):
        notes.create(db, person_id=p.id, author_id=admin.id, body="   ")


def test_create_rejects_overlong(db):
    p, admin, _ = _seed(db)
    with pytest.raises(notes.NoteError):
        notes.create(db, person_id=p.id, author_id=admin.id, body="x" * 2001)


def test_delete_permission(db):
    p, admin, parent = _seed(db)
    n = notes.create(db, person_id=p.id, author_id=parent.id, body="mine")
    other = auth.create_user(db, username="dad", password="pw", display_name="Dad", role="parent")
    assert notes.delete(db, note_id=n["id"], requester_id=other.id, requester_role="parent") == "forbidden"
    assert notes.delete(db, note_id=n["id"], requester_id=parent.id, requester_role="parent") == "deleted"
    assert notes.delete(db, note_id=999, requester_id=admin.id, requester_role="admin") == "not_found"


def test_admin_can_delete_anyones(db):
    p, admin, parent = _seed(db)
    n = notes.create(db, person_id=p.id, author_id=parent.id, body="theirs")
    assert notes.delete(db, note_id=n["id"], requester_id=admin.id, requester_role="admin") == "deleted"


def test_count_recent(db):
    p, admin, _ = _seed(db)
    notes.create(db, person_id=p.id, author_id=admin.id, body="new")
    past = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=24)
    future = datetime.now(UTC).replace(tzinfo=None) + timedelta(hours=1)
    assert notes.count_recent(db, since=past) == 1
    assert notes.count_recent(db, since=future) == 0
```

- [ ] **Step 2** — Run, expect FAIL (no module). `cd backend && .venv/Scripts/python -m pytest tests/test_notes_service.py -v`

- [ ] **Step 3** — `backend/app/models/note.py`:

```python
from datetime import datetime, UTC
from sqlalchemy import ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base

MAX_NOTE_LEN = 2000


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class Note(Base):
    __tablename__ = "notes"
    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id"), nullable=False, index=True)
    author_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)
```

- [ ] **Step 4** — In `backend/app/models/__init__.py` add (matching the file's existing style): `from app.models.note import Note  # noqa: F401`.

- [ ] **Step 5** — `backend/app/services/notes.py`:

```python
from datetime import datetime
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from app.models.note import Note, MAX_NOTE_LEN
from app.models.user import User


class NoteError(ValueError):
    """Raised when a note body fails validation."""


def _clean_body(body: str) -> str:
    b = (body or "").strip()
    if not b:
        raise NoteError("Note cannot be empty.")
    if len(b) > MAX_NOTE_LEN:
        raise NoteError(f"Note is too long (max {MAX_NOTE_LEN} characters).")
    return b


def _to_dict(n: Note, author_name: str) -> dict:
    return {"id": n.id, "person_id": n.person_id, "author_user_id": n.author_user_id,
            "author_name": author_name, "body": n.body, "created_at": n.created_at}


def list_for_person(db: Session, person_id: int) -> list[dict]:
    rows = db.execute(
        select(Note, User.display_name).join(User, User.id == Note.author_user_id)
        .where(Note.person_id == person_id)
        .order_by(Note.created_at.desc(), Note.id.desc())
    ).all()
    return [_to_dict(n, name) for n, name in rows]


def create(db: Session, *, person_id: int, author_id: int, body: str) -> dict:
    n = Note(person_id=person_id, author_user_id=author_id, body=_clean_body(body))
    db.add(n); db.commit(); db.refresh(n)
    return _to_dict(n, db.get(User, author_id).display_name)


def delete(db: Session, *, note_id: int, requester_id: int, requester_role: str) -> str:
    n = db.get(Note, note_id)
    if n is None:
        return "not_found"
    if requester_role != "admin" and n.author_user_id != requester_id:
        return "forbidden"
    db.delete(n); db.commit()
    return "deleted"


def count_recent(db: Session, *, since: datetime) -> int:
    return db.scalar(select(func.count()).select_from(Note).where(Note.created_at >= since)) or 0
```

- [ ] **Step 6** — `backend/migrations/versions/a1b2c3d4e5f6_notes_table.py`:

```python
"""notes table

Revision ID: a1b2c3d4e5f6
Revises: 636c8194274e
Create Date: 2026-06-24 00:00:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "636c8194274e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "notes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("person_id", sa.Integer(), sa.ForeignKey("people.id"), nullable=False),
        sa.Column("author_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_notes_person_id", "notes", ["person_id"])


def downgrade() -> None:
    op.drop_index("ix_notes_person_id", table_name="notes")
    op.drop_table("notes")
```

- [ ] **Step 7** — Run service tests (PASS) + migration smoke (`...alembic upgrade head` shows `636c8194274e -> a1b2c3d4e5f6`).

- [ ] **Step 8** — Commit: `git add -A && git commit -m "feat(notes): model, validated service, migration"`

---

## Task 2: Notes schema + router

**Files:** Create `backend/app/schemas/note.py`, `backend/app/routers/notes.py`; Modify `backend/app/main.py`; Test `backend/tests/test_notes_api.py`.

**Interfaces — Produces:** `GET /api/people/{pid}/notes` (auth) · `POST /api/people/{pid}/notes` (auth, author=user; 422 invalid) · `DELETE /api/notes/{note_id}` (author/admin; 403/404).

- [ ] **Step 1 — failing API tests** `backend/tests/test_notes_api.py` (use the `env`/`_login` TestClient fixture pattern from `tests/test_contacts_api.py`; seed users admin/mom/dad (parent) and a person "Mom"):

```python
def test_parent_can_post_and_list(env):
    _login(env, "mom")
    r = env.post("/api/people/1/notes", json={"body": "Picked up groceries"})
    assert r.status_code == 200 and r.json()["author_name"] == "Mom"
    assert env.get("/api/people/1/notes").json()[0]["body"] == "Picked up groceries"

def test_empty_body_rejected(env):
    _login(env, "mom")
    assert env.post("/api/people/1/notes", json={"body": "   "}).status_code == 422

def test_other_parent_cannot_delete(env):
    _login(env, "mom")
    nid = env.post("/api/people/1/notes", json={"body": "mine"}).json()["id"]
    env.post("/api/auth/logout"); _login(env, "dad")
    assert env.delete(f"/api/notes/{nid}").status_code == 403

def test_admin_can_delete_any(env):
    _login(env, "mom")
    nid = env.post("/api/people/1/notes", json={"body": "mine"}).json()["id"]
    env.post("/api/auth/logout"); _login(env, "admin")
    assert env.delete(f"/api/notes/{nid}").status_code == 200
    assert env.delete(f"/api/notes/{nid}").status_code == 404
```

- [ ] **Step 2** — Run, expect FAIL (404).
- [ ] **Step 3** — `backend/app/schemas/note.py`:

```python
from datetime import datetime
from pydantic import BaseModel

class NoteIn(BaseModel):
    body: str

class NoteOut(BaseModel):
    id: int
    person_id: int
    author_user_id: int
    author_name: str
    body: str
    created_at: datetime
```

- [ ] **Step 4** — `backend/app/routers/notes.py`:

```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db import get_db
from app.deps import current_user
from app.models.user import User
from app.schemas.note import NoteIn, NoteOut
from app.services import notes as svc

router = APIRouter(prefix="/api", tags=["notes"])

@router.get("/people/{pid}/notes", response_model=list[NoteOut])
def list_notes(pid: int, db: Session = Depends(get_db), _: User = Depends(current_user)):
    return svc.list_for_person(db, pid)

@router.post("/people/{pid}/notes", response_model=NoteOut)
def add_note(pid: int, body: NoteIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    try:
        return svc.create(db, person_id=pid, author_id=user.id, body=body.body)
    except svc.NoteError as e:
        raise HTTPException(status_code=422, detail=str(e))

@router.delete("/notes/{note_id}")
def delete_note(note_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    r = svc.delete(db, note_id=note_id, requester_id=user.id, requester_role=user.role)
    if r == "not_found":
        raise HTTPException(status_code=404, detail="Note not found")
    if r == "forbidden":
        raise HTTPException(status_code=403, detail="You can only delete your own notes")
    return {"ok": True}
```

- [ ] **Step 5** — Register in `backend/app/main.py` (add `notes` to the `from app.routers import (...)` line and `app.include_router(notes.router)`).
- [ ] **Step 6** — Run tests (PASS).
- [ ] **Step 7** — Commit: `git add -A && git commit -m "feat(notes): REST router with author-or-admin delete"`

---

## Task 3: Notes MCP tools

**Files:** Modify `mcpserver/tools_read.py`, `mcpserver/tools_write.py`; Test `mcpserver/tests/test_tools_notes.py`.

**Interfaces — Produces:** `familyhub_list_notes(person)`, `familyhub_add_note(person, body)` (author = `admin_user_id`).

- [ ] **Step 1 — failing tests** `mcpserver/tests/test_tools_notes.py` (use the `wired` fixture from `tests/test_tools_write.py`; seed admin + person "Dad"):

```python
def test_add_then_list_note(wired):
    add = tools_write.familyhub_add_note(person="Dad", body="Refill due Friday")
    assert "note_id" in add and "Dad" in add["summary"]
    listed = tools_read.familyhub_list_notes(person="Dad")
    assert listed["notes"][0]["body"] == "Refill due Friday" and listed["notes"][0]["author"] == "Admin"

def test_add_note_rejects_empty(wired):
    assert "error" in tools_write.familyhub_add_note(person="Dad", body="   ")
```

- [ ] **Step 2** — Run, expect FAIL.
- [ ] **Step 3** — `tools_read.py`: add `notes as notes_svc` to the services import; append:

```python
@mcp.tool(annotations={"readOnlyHint": True})
def familyhub_list_notes(person: str) -> dict:
    """List the shared notes about a person (newest first)."""
    with session() as db:
        p = resolve_person(db, person)
        rows = notes_svc.list_for_person(db, p.id)
        out = [{"author": r["author_name"], "body": r["body"], "at": r["created_at"].isoformat()} for r in rows]
        return {"person": p.name, "notes": out, "summary": f"{len(out)} note(s) about {p.name}."}
```

- [ ] **Step 4** — `tools_write.py`: add `notes as notes_svc` to the services import (and ensure `admin_user_id` is imported from `mcpserver.context`); append:

```python
@mcp.tool()
def familyhub_add_note(person: str, body: str) -> dict:
    """Add a shared note about a person (dad or mom); attributed to the admin account."""
    with session() as db:
        p = resolve_person(db, person)
        try:
            n = notes_svc.create(db, person_id=p.id, author_id=admin_user_id(db), body=body)
        except notes_svc.NoteError as e:
            return {"error": str(e)}
        return {"note_id": n["id"], "summary": f"Added a note about {p.name}."}
```

- [ ] **Step 5** — Run tests (PASS).
- [ ] **Step 6** — Commit: `git add -A && git commit -m "feat(notes): MCP list_notes/add_note over shared service"`

---

## Task 4: Bills backend (model + service + migration)

**Files:** Create `backend/app/models/bill.py`, `backend/app/services/bills.py`, `backend/migrations/versions/b2c3d4e5f6a1_bills_table.py`; Modify `backend/app/models/__init__.py`; Test `backend/tests/test_bills_service.py`.

**Interfaces — Produces:**
- `Bill` (table `bills`): `id, name:str, holder:str|None, cadence:str("monthly"|"annual"), month:int|None, due_day_start:int, due_day_end:int|None, active:bool=True`; `BILL_CADENCES=("monthly","annual")`
- `bills.list_bills(db) -> list[Bill]`; `create(db, **fields) -> Bill`; `update(db, bill_id, **fields) -> Bill|None`; `delete(db, bill_id) -> bool`
- `bills.next_due(bill, today: date) -> date`
- `bills.day_label(bill) -> str`
- `bills.due_soon(db, *, today: date, within_days: int = 7) -> list[dict]` keys `id, name, holder, next_due, day_label`

- [ ] **Step 1 — failing tests** `backend/tests/test_bills_service.py`:

```python
from datetime import date
from app.services import bills


def test_next_due_monthly_this_then_next_month(db):
    b = bills.create(db, name="Mastercard", cadence="monthly", due_day_start=3)
    assert bills.next_due(b, date(2026, 6, 1)) == date(2026, 6, 3)    # later this month
    assert bills.next_due(b, date(2026, 6, 4)) == date(2026, 7, 3)    # already passed -> next month


def test_next_due_monthly_day_clamped_to_month_length(db):
    b = bills.create(db, name="X", cadence="monthly", due_day_start=31)
    assert bills.next_due(b, date(2026, 2, 1)) == date(2026, 2, 28)   # Feb clamps to 28


def test_next_due_annual_rolls_year(db):
    b = bills.create(db, name="CAA", cadence="annual", month=10, due_day_start=1)
    assert bills.next_due(b, date(2026, 6, 1)) == date(2026, 10, 1)
    assert bills.next_due(b, date(2026, 11, 1)) == date(2027, 10, 1)


def test_day_label_range_vs_single(db):
    single = bills.create(db, name="Bell", cadence="monthly", due_day_start=16)
    rng = bills.create(db, name="Enbridge", cadence="monthly", due_day_start=15, due_day_end=19)
    assert bills.day_label(single) == "16th"
    assert bills.day_label(rng) == "15th–19th"


def test_due_soon_window(db):
    bills.create(db, name="Soon", cadence="monthly", due_day_start=date(2026, 6, 26).day)
    bills.create(db, name="Later", cadence="monthly", due_day_start=20)  # far in a 7-day window from the 22nd
    due = bills.due_soon(db, today=date(2026, 6, 22), within_days=7)
    names = [d["name"] for d in due]
    assert "Soon" in names and "Later" not in names
```

- [ ] **Step 2** — Run, expect FAIL.
- [ ] **Step 3** — `backend/app/models/bill.py`:

```python
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base

BILL_CADENCES = ("monthly", "annual")


class Bill(Base):
    __tablename__ = "bills"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(nullable=False)
    holder: Mapped[str | None] = mapped_column(nullable=True)
    cadence: Mapped[str] = mapped_column(default="monthly", nullable=False)
    month: Mapped[int | None] = mapped_column(nullable=True)
    due_day_start: Mapped[int] = mapped_column(nullable=False)
    due_day_end: Mapped[int | None] = mapped_column(nullable=True)
    active: Mapped[bool] = mapped_column(default=True, nullable=False)
```

- [ ] **Step 4** — Register in `backend/app/models/__init__.py`: `from app.models.bill import Bill  # noqa: F401`.

- [ ] **Step 5** — `backend/app/services/bills.py`:

```python
import calendar
from datetime import date
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.bill import Bill


def list_bills(db: Session) -> list[Bill]:
    return list(db.scalars(select(Bill).order_by(Bill.name)))


def create(db: Session, *, name, cadence="monthly", due_day_start, holder=None,
           month=None, due_day_end=None, active=True) -> Bill:
    b = Bill(name=name, cadence=cadence, due_day_start=due_day_start, holder=holder,
             month=month, due_day_end=due_day_end, active=active)
    db.add(b); db.commit(); db.refresh(b)
    return b


def update(db: Session, bill_id: int, **fields) -> Bill | None:
    b = db.get(Bill, bill_id)
    if b is None:
        return None
    for k, v in fields.items():
        setattr(b, k, v)
    db.commit(); db.refresh(b)
    return b


def delete(db: Session, bill_id: int) -> bool:
    b = db.get(Bill, bill_id)
    if b is None:
        return False
    db.delete(b); db.commit()
    return True


def _clamp(year: int, month: int, day: int) -> date:
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))


def next_due(bill: Bill, today: date) -> date:
    if bill.cadence == "annual":
        m = bill.month or 1
        cand = _clamp(today.year, m, bill.due_day_start)
        return cand if cand >= today else _clamp(today.year + 1, m, bill.due_day_start)
    cand = _clamp(today.year, today.month, bill.due_day_start)
    if cand >= today:
        return cand
    ny, nm = (today.year + 1, 1) if today.month == 12 else (today.year, today.month + 1)
    return _clamp(ny, nm, bill.due_day_start)


_SUFFIX = lambda d: "th" if 11 <= d % 100 <= 13 else {1: "st", 2: "nd", 3: "rd"}.get(d % 10, "th")


def day_label(bill: Bill) -> str:
    s = f"{bill.due_day_start}{_SUFFIX(bill.due_day_start)}"
    if bill.due_day_end:
        return f"{s}–{bill.due_day_end}{_SUFFIX(bill.due_day_end)}"
    return s


def due_soon(db: Session, *, today: date, within_days: int = 7) -> list[dict]:
    out = []
    for b in list_bills(db):
        if not b.active:
            continue
        nd = next_due(b, today)
        if 0 <= (nd - today).days <= within_days:
            out.append({"id": b.id, "name": b.name, "holder": b.holder,
                        "next_due": nd, "day_label": day_label(b)})
    out.sort(key=lambda d: d["next_due"])
    return out
```

- [ ] **Step 6** — `backend/migrations/versions/b2c3d4e5f6a1_bills_table.py` (revises `a1b2c3d4e5f6`):

```python
"""bills table

Revision ID: b2c3d4e5f6a1
Revises: a1b2c3d4e5f6
Create Date: 2026-06-24 00:00:01
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "b2c3d4e5f6a1"
down_revision: Union[str, Sequence[str], None] = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "bills",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("holder", sa.String(), nullable=True),
        sa.Column("cadence", sa.String(), nullable=False),
        sa.Column("month", sa.Integer(), nullable=True),
        sa.Column("due_day_start", sa.Integer(), nullable=False),
        sa.Column("due_day_end", sa.Integer(), nullable=True),
        sa.Column("active", sa.Boolean(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("bills")
```

- [ ] **Step 7** — Run service tests (PASS) + migration smoke.
- [ ] **Step 8** — Commit: `git add -A && git commit -m "feat(bills): model, recurrence service, migration"`

---

## Task 5: Bills schema + router

**Files:** Create `backend/app/schemas/bill.py`, `backend/app/routers/bills.py`; Modify `backend/app/main.py`; Test `backend/tests/test_bills_api.py`.

**Interfaces — Produces:** `GET /api/bills` (auth) · `POST/PUT/DELETE /api/bills[/{id}]` (admin); 422 on bad cadence.

- [ ] **Step 1 — failing API tests** (env fixture; admin + a parent "mom"):

```python
def test_admin_crud_and_parent_readonly(env):
    _login(env, "admin")
    r = env.post("/api/bills", json={"name": "Hydro", "cadence": "monthly", "due_day_start": 20, "due_day_end": 23})
    assert r.status_code == 200
    bid = r.json()["id"]
    assert env.get("/api/bills").status_code == 200
    assert env.put(f"/api/bills/{bid}", json={"name": "Hydro", "cadence": "monthly", "due_day_start": 21}).status_code == 200
    env.post("/api/auth/logout"); _login(env, "mom")
    assert env.get("/api/bills").status_code == 200            # parent can read
    assert env.post("/api/bills", json={"name": "X", "cadence": "monthly", "due_day_start": 1}).status_code == 403

def test_bad_cadence_422(env):
    _login(env, "admin")
    assert env.post("/api/bills", json={"name": "X", "cadence": "weekly", "due_day_start": 1}).status_code == 422
```

- [ ] **Step 2** — Run, expect FAIL.
- [ ] **Step 3** — `backend/app/schemas/bill.py`:

```python
from pydantic import BaseModel, ConfigDict

class BillIn(BaseModel):
    name: str
    cadence: str = "monthly"
    due_day_start: int
    holder: str | None = None
    month: int | None = None
    due_day_end: int | None = None
    active: bool = True

class BillOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    holder: str | None
    cadence: str
    month: int | None
    due_day_start: int
    due_day_end: int | None
    active: bool
```

- [ ] **Step 4** — `backend/app/routers/bills.py`:

```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db import get_db
from app.deps import current_user, require_role
from app.models.bill import BILL_CADENCES
from app.schemas.bill import BillIn, BillOut
from app.services import bills as svc

router = APIRouter(prefix="/api/bills", tags=["bills"])
_admin = require_role("admin")


def _validate(body: BillIn):
    if body.cadence not in BILL_CADENCES:
        raise HTTPException(422, f"cadence must be one of: {', '.join(BILL_CADENCES)}")
    if body.cadence == "annual" and not body.month:
        raise HTTPException(422, "annual bills need a month")


@router.get("", response_model=list[BillOut])
def list_(db: Session = Depends(get_db), _=Depends(current_user)):
    return svc.list_bills(db)


@router.post("", response_model=BillOut)
def create(body: BillIn, db: Session = Depends(get_db), _=Depends(_admin)):
    _validate(body)
    return svc.create(db, **body.model_dump())


@router.put("/{bill_id}", response_model=BillOut)
def update(bill_id: int, body: BillIn, db: Session = Depends(get_db), _=Depends(_admin)):
    _validate(body)
    b = svc.update(db, bill_id, **body.model_dump())
    if b is None:
        raise HTTPException(404, "Bill not found")
    return b


@router.delete("/{bill_id}")
def delete(bill_id: int, db: Session = Depends(get_db), _=Depends(_admin)):
    if not svc.delete(db, bill_id):
        raise HTTPException(404, "Bill not found")
    return {"ok": True}
```

- [ ] **Step 5** — Register `bills.router` in `main.py`.
- [ ] **Step 6** — Run tests (PASS).
- [ ] **Step 7** — Commit: `git add -A && git commit -m "feat(bills): schema + admin CRUD router"`

---

## Task 6: Med pickup backend (model + service + migration)

**Files:** Create `backend/app/models/med_pickup.py`, `backend/app/services/med_pickups.py`, `backend/migrations/versions/c3d4e5f6a1b2_med_pickups_table.py`; Modify `backend/app/models/__init__.py`; Test `backend/tests/test_med_pickups_service.py`.

**Interfaces — Produces:**
- `MedPickup` (table `med_pickups`): `id, person_id:int FK people unique, cadence:str, next_pickup:date, active:bool=True`; `PICKUP_CADENCES=("weekly","biweekly","monthly")`
- `med_pickups.get_for_person(db, person_id) -> MedPickup|None`; `list_all(db) -> list[MedPickup]`
- `med_pickups.upsert(db, *, person_id, cadence, next_pickup) -> MedPickup`
- `med_pickups.mark_picked_up(db, person_id) -> MedPickup|None` (rolls forward)
- `med_pickups.due_soon(db, *, today, within_days=3) -> list[dict]` keys `person_id, person_name, next_pickup`

- [ ] **Step 1 — failing tests** `backend/tests/test_med_pickups_service.py`:

```python
from datetime import date
from app.services import med_pickups as mp, people


def test_upsert_creates_then_updates(db):
    p = people.create_person(db, name="Lise", slug="mom", color="#a855f7")
    mp.upsert(db, person_id=p.id, cadence="monthly", next_pickup=date(2026, 7, 1))
    mp.upsert(db, person_id=p.id, cadence="biweekly", next_pickup=date(2026, 7, 5))
    row = mp.get_for_person(db, p.id)
    assert row.cadence == "biweekly" and row.next_pickup == date(2026, 7, 5)
    assert len(mp.list_all(db)) == 1     # single schedule per person


def test_mark_picked_up_rolls(db):
    p = people.create_person(db, name="Werner", slug="dad", color="#1f6feb")
    mp.upsert(db, person_id=p.id, cadence="biweekly", next_pickup=date(2026, 6, 24))
    assert mp.mark_picked_up(db, p.id).next_pickup == date(2026, 7, 8)   # +14
    mp.upsert(db, person_id=p.id, cadence="monthly", next_pickup=date(2026, 1, 31))
    assert mp.mark_picked_up(db, p.id).next_pickup == date(2026, 2, 28)  # +1 month, clamped


def test_due_soon(db):
    p = people.create_person(db, name="Lise", slug="mom", color="#a855f7")
    mp.upsert(db, person_id=p.id, cadence="monthly", next_pickup=date(2026, 6, 26))
    assert [d["person_name"] for d in mp.due_soon(db, today=date(2026, 6, 24), within_days=3)] == ["Lise"]
    assert mp.due_soon(db, today=date(2026, 6, 1), within_days=3) == []
```

- [ ] **Step 2** — Run, expect FAIL.
- [ ] **Step 3** — `backend/app/models/med_pickup.py`:

```python
from datetime import date
from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base

PICKUP_CADENCES = ("weekly", "biweekly", "monthly")


class MedPickup(Base):
    __tablename__ = "med_pickups"
    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id"), nullable=False, unique=True)
    cadence: Mapped[str] = mapped_column(default="monthly", nullable=False)
    next_pickup: Mapped[date] = mapped_column(nullable=False)
    active: Mapped[bool] = mapped_column(default=True, nullable=False)
```

- [ ] **Step 4** — Register in `models/__init__.py`: `from app.models.med_pickup import MedPickup  # noqa: F401`.

- [ ] **Step 5** — `backend/app/services/med_pickups.py`:

```python
import calendar
from datetime import date, timedelta
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.med_pickup import MedPickup
from app.models.person import Person


def get_for_person(db: Session, person_id: int) -> MedPickup | None:
    return db.scalar(select(MedPickup).where(MedPickup.person_id == person_id))


def list_all(db: Session) -> list[MedPickup]:
    return list(db.scalars(select(MedPickup)))


def upsert(db: Session, *, person_id: int, cadence: str, next_pickup: date) -> MedPickup:
    row = get_for_person(db, person_id)
    if row is None:
        row = MedPickup(person_id=person_id, cadence=cadence, next_pickup=next_pickup)
        db.add(row)
    else:
        row.cadence = cadence
        row.next_pickup = next_pickup
    db.commit(); db.refresh(row)
    return row


def _advance(d: date, cadence: str) -> date:
    if cadence == "weekly":
        return d + timedelta(days=7)
    if cadence == "biweekly":
        return d + timedelta(days=14)
    ny, nm = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
    return date(ny, nm, min(d.day, calendar.monthrange(ny, nm)[1]))


def mark_picked_up(db: Session, person_id: int) -> MedPickup | None:
    row = get_for_person(db, person_id)
    if row is None:
        return None
    row.next_pickup = _advance(row.next_pickup, row.cadence)
    db.commit(); db.refresh(row)
    return row


def due_soon(db: Session, *, today: date, within_days: int = 3) -> list[dict]:
    out = []
    for row in db.execute(
        select(MedPickup, Person).join(Person, Person.id == MedPickup.person_id)
        .where(MedPickup.active.is_(True))
    ).all():
        m, p = row
        if 0 <= (m.next_pickup - today).days <= within_days:
            out.append({"person_id": p.id, "person_name": p.name, "next_pickup": m.next_pickup})
    out.sort(key=lambda d: d["next_pickup"])
    return out
```

- [ ] **Step 6** — `backend/migrations/versions/c3d4e5f6a1b2_med_pickups_table.py` (revises `b2c3d4e5f6a1`): create `med_pickups` with the columns above; `person_id` unique. (Mirror the bills migration structure; `next_pickup` = `sa.Date()`, `active` = `sa.Boolean()`, and `sa.UniqueConstraint("person_id")` or `unique=True` on the column.)

- [ ] **Step 7** — Run service tests (PASS) + migration smoke (chains to `c3d4e5f6a1b2`).
- [ ] **Step 8** — Commit: `git add -A && git commit -m "feat(pickup): med pack pickup model, service, migration"`

---

## Task 7: Med pickup schema + router

**Files:** Create `backend/app/schemas/med_pickup.py`, `backend/app/routers/med_pickups.py`; Modify `backend/app/main.py`; Test `backend/tests/test_med_pickups_api.py`.

**Interfaces — Produces:** `GET /api/med-pickups` (auth) · `PUT /api/people/{pid}/med-pickup` (admin, upsert) · `POST /api/people/{pid}/med-pickup/done` (admin, roll).

- [ ] **Step 1 — failing API tests** (env fixture; admin + parent "mom" + person id 1):

```python
def test_set_list_and_mark_done(env):
    _login(env, "admin")
    assert env.put("/api/people/1/med-pickup", json={"cadence": "biweekly", "next_pickup": "2026-06-24"}).status_code == 200
    assert env.get("/api/med-pickups").json()[0]["cadence"] == "biweekly"
    done = env.post("/api/people/1/med-pickup/done")
    assert done.status_code == 200 and done.json()["next_pickup"] == "2026-07-08"

def test_bad_cadence_422_and_parent_forbidden(env):
    _login(env, "admin")
    assert env.put("/api/people/1/med-pickup", json={"cadence": "daily", "next_pickup": "2026-06-24"}).status_code == 422
    env.post("/api/auth/logout"); _login(env, "mom")
    assert env.put("/api/people/1/med-pickup", json={"cadence": "weekly", "next_pickup": "2026-06-24"}).status_code == 403
```

- [ ] **Step 2** — Run, expect FAIL.
- [ ] **Step 3** — `backend/app/schemas/med_pickup.py`:

```python
from datetime import date
from pydantic import BaseModel, ConfigDict

class PickupIn(BaseModel):
    cadence: str
    next_pickup: date

class PickupOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    person_id: int
    cadence: str
    next_pickup: date
    active: bool
```

- [ ] **Step 4** — `backend/app/routers/med_pickups.py`:

```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db import get_db
from app.deps import current_user, require_role
from app.models.med_pickup import PICKUP_CADENCES
from app.schemas.med_pickup import PickupIn, PickupOut
from app.services import med_pickups as svc

router = APIRouter(prefix="/api", tags=["med_pickups"])
_admin = require_role("admin")


@router.get("/med-pickups", response_model=list[PickupOut])
def list_(db: Session = Depends(get_db), _=Depends(current_user)):
    return svc.list_all(db)


@router.put("/people/{pid}/med-pickup", response_model=PickupOut)
def set_(pid: int, body: PickupIn, db: Session = Depends(get_db), _=Depends(_admin)):
    if body.cadence not in PICKUP_CADENCES:
        raise HTTPException(422, f"cadence must be one of: {', '.join(PICKUP_CADENCES)}")
    return svc.upsert(db, person_id=pid, cadence=body.cadence, next_pickup=body.next_pickup)


@router.post("/people/{pid}/med-pickup/done", response_model=PickupOut)
def done(pid: int, db: Session = Depends(get_db), _=Depends(_admin)):
    row = svc.mark_picked_up(db, pid)
    if row is None:
        raise HTTPException(404, "No pickup schedule for this person")
    return row
```

- [ ] **Step 5** — Register `med_pickups.router` in `main.py`.
- [ ] **Step 6** — Run tests (PASS).
- [ ] **Step 7** — Commit: `git add -A && git commit -m "feat(pickup): schema + admin set/list/done router"`

---

## Task 8: Today reminders rollup

**Files:** Modify `backend/app/services/today.py`, `backend/app/schemas/today.py`, `backend/app/routers/today.py`; Test `backend/tests/test_today_api.py`.

**Interfaces — Produces:** `today.today_reminders(db, *, now, today) -> {new_notes_count:int, bills_due:list[dict], med_pickups_due:list[dict]}`; `/api/today` includes those three fields.

- [ ] **Step 1 — failing API test** `backend/tests/test_today_api.py` (env fixture; admin):

```python
def test_today_includes_reminder_fields(env):
    env.post("/api/auth/login", json={"username": "admin", "password": "pw"})
    body = env.get("/api/today").json()
    assert body["new_notes_count"] == 0
    assert body["bills_due"] == []
    assert body["med_pickups_due"] == []
```

- [ ] **Step 2** — Run, expect FAIL (fields missing).
- [ ] **Step 3** — `backend/app/services/today.py`: change the datetime import to include `UTC` (`from datetime import date, datetime, time, timedelta, UTC`); add `bills, med_pickups` to the services import; append:

```python
def today_reminders(db: Session, *, now: datetime, today: date) -> dict:
    cutoff = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=24)
    from app.services import notes
    return {
        "new_notes_count": notes.count_recent(db, since=cutoff),
        "bills_due": bills.due_soon(db, today=today, within_days=7),
        "med_pickups_due": med_pickups.due_soon(db, today=today, within_days=3),
    }
```

- [ ] **Step 4** — `backend/app/schemas/today.py`: add nested out-models and extend `TodayOut`:

```python
class BillDueOut(BaseModel):
    id: int
    name: str
    holder: str | None
    next_due: date
    day_label: str

class PickupDueOut(BaseModel):
    person_id: int
    person_name: str
    next_pickup: date

# on TodayOut, add:
    new_notes_count: int
    bills_due: list[BillDueOut]
    med_pickups_due: list[PickupDueOut]
```

- [ ] **Step 5** — `backend/app/routers/today.py`: add a naive-local-now helper and merge:

```python
def _local_now() -> datetime:
    return datetime.now(UTC).astimezone(ZoneInfo(get_settings().app_timezone)).replace(tzinfo=None)

@router.get("/today", response_model=TodayOut)
def today(db: Session = Depends(get_db), _=Depends(current_user)):
    now = _local_now()
    roll = svc.today_rollup(db, today=now.date())
    rem = svc.today_reminders(db, now=now, today=now.date())
    return {**roll, **rem}
```

- [ ] **Step 6** — Run test (PASS); also run the full backend suite to confirm no regression in existing `/today` consumers.
- [ ] **Step 7** — Commit: `git add -A && git commit -m "feat(reminders): merge notes/bills/pickup reminders into /today"`

---

## Task 9: Frontend types + query hooks

**Files:** Modify `frontend/src/api/types.ts`, `frontend/src/api/hooks.ts`.

- [ ] **Step 1** — `types.ts`: add and extend:

```typescript
export interface Note { id: number; person_id: number; author_user_id: number; author_name: string; body: string; created_at: string; }
export interface Bill { id: number; name: string; holder: string | null; cadence: "monthly" | "annual"; month: number | null; due_day_start: number; due_day_end: number | null; active: boolean; }
export interface BillDue { id: number; name: string; holder: string | null; next_due: string; day_label: string; }
export interface PickupDue { person_id: number; person_name: string; next_pickup: string; }
export interface MedPickup { id: number; person_id: number; cadence: "weekly" | "biweekly" | "monthly"; next_pickup: string; active: boolean; }
```
Extend `TodayData` with: `new_notes_count: number; bills_due: BillDue[]; med_pickups_due: PickupDue[];`

- [ ] **Step 2** — `hooks.ts`: add to `keys`: `notes: (pid: number) => ["notes", pid] as const,` `bills: ["bills"] as const,` `medPickups: ["medPickups"] as const,`. Add `Note` to the type import and a hook:

```typescript
export function useNotes(personId: number | null) {
  return useQuery({ queryKey: keys.notes(personId ?? 0), enabled: personId != null,
    queryFn: () => api.get<Note[]>(`/api/people/${personId}/notes`) });
}
```

- [ ] **Step 3** — `npx tsc --noEmit` (no errors).
- [ ] **Step 4** — Commit: `git add -A && git commit -m "feat(ui): types + hooks for notes/bills/pickups"`

---

## Task 10: Notes screen + nav tabs

**Files:** Create `frontend/src/screens/Notes.tsx`, `frontend/src/screens/Notes.test.tsx`; Modify `frontend/src/lib/format.ts`, `frontend/src/parent/ParentLayout.tsx`, `frontend/src/admin/AdminLayout.tsx`.

- [ ] **Step 1 — failing test** `Notes.test.tsx` (mock `api.get`: `/api/people` → `[{id:1,name:"Mom",slug:"mom",color:"#a855f7"}]`; `/api/people/1/notes` → two notes authored by user 2 ("Mom","Ate lunch") and user 9 ("Admin","Refill Friday")). Assert: with `useAuth` → `{id:2,role:"parent"}` the delete button `aria-label="Delete note: Ate lunch"` exists but not for "Refill Friday"; with `{id:99,role:"admin"}` both delete buttons exist.

- [ ] **Step 2** — Run, expect FAIL.
- [ ] **Step 3** — Create `Notes.tsx` (person picker, post textarea, list, author-or-admin delete):

```tsx
import { useState } from "react";
import { NotebookPen, Trash2, Send } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../lib/auth";
import { usePersonPicker } from "../lib/personPicker";
import { keys, useApiMutation, useNotes } from "@/api/hooks";
import type { Note } from "../api/types";
import { formatRelative } from "../lib/format";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "../components/EmptyState";

export function Notes() {
  const { user } = useAuth();
  const { selected, picker } = usePersonPicker();
  const { data: notes, isLoading } = useNotes(selected);
  const [draft, setDraft] = useState("");
  const add = useApiMutation((body: string) => api.post(`/api/people/${selected}/notes`, { body }),
    { success: "Note added", invalidate: [keys.notes(selected ?? 0)], onDone: () => setDraft("") });
  const remove = useApiMutation((n: Note) => api.delete(`/api/notes/${n.id}`),
    { success: "Note removed", invalidate: [keys.notes(selected ?? 0)] });
  const canDelete = (n: Note) => user?.role === "admin" || user?.id === n.author_user_id;

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Notes</h2>
      {picker}
      <Card className="flex max-w-2xl flex-col gap-3 p-5">
        <Textarea placeholder="Leave a note…" value={draft} onChange={(e) => setDraft(e.target.value)}
          aria-label="New note" rows={3} maxLength={2000} />
        <Button className="self-end" onClick={() => draft.trim() && add.mutate(draft)} disabled={add.isPending || !draft.trim()}>
          <Send /> Post note
        </Button>
      </Card>
      {isLoading && <Skeleton className="h-24 w-full rounded-2xl" />}
      {!isLoading && (notes?.length ?? 0) === 0 && (
        <EmptyState icon={NotebookPen} title="No notes yet" hint="Notes you leave here are shared with the family." />
      )}
      <div className="flex flex-col gap-3">
        {notes?.map((n) => (
          <Card key={n.id} className="flex flex-col gap-2 p-4">
            <p className="whitespace-pre-wrap text-big">{n.body}</p>
            <div className="flex items-center justify-between gap-3 text-base text-muted-foreground">
              <span><span className="font-semibold">{n.author_name}</span> · {formatRelative(n.created_at)}</span>
              {canDelete(n) && (
                <Button variant="ghost" size="sm" onClick={() => remove.mutate(n)} aria-label={`Delete note: ${n.body}`}>
                  <Trash2 />
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4** — Append `formatRelative` to `lib/format.ts`:

```typescript
export function formatRelative(iso: string, now: Date = new Date()): string {
  const then = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  const min = Math.round((now.getTime() - then.getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.round(hr / 24);
  return `${day} day${day === 1 ? "" : "s"} ago`;
}
```

- [ ] **Step 5** — Add the Notes tab to **both** shells: import `Notes` + `NotebookPen`; add `"notes"` to the `Tab` union; add `{ id: "notes", label: "Notes", icon: NotebookPen }` to `TABS`; render `{tab === "notes" && <Notes />}`; and pass `onOpenNotes={() => setTab("notes")}` to `<Today …/>` (prop used in Task 13).

- [ ] **Step 6** — Run `Notes.test.tsx` (PASS) + `npm run build`.
- [ ] **Step 7** — Commit: `git add -A && git commit -m "feat(notes): Notes screen + nav tab on both shells"`

---

## Task 11: Bills admin screen + nav tab

**Files:** Create `frontend/src/screens/Bills.tsx`, `frontend/src/screens/Bills.test.tsx`; Modify `frontend/src/admin/AdminLayout.tsx`.

- [ ] **Step 1 — failing test** `Bills.test.tsx` (mock `api.get("/api/bills")` → `[{id:1,name:"Hydro",holder:null,cadence:"monthly",month:null,due_day_start:20,due_day_end:23,active:true}]`): with `useAuth` admin, asserts "Hydro" and the "20th–23rd" label render and an "Add bill" button exists; with parent, the add form is absent.

- [ ] **Step 2** — Run, expect FAIL.
- [ ] **Step 3** — Create `Bills.tsx` — admin-managed list + add/edit/delete using `useQuery(keys.bills)`, `useApiMutation`, `ConfirmDialog`, `Card`, `Input`, `Select` (cadence monthly/annual; show month field only when annual; due-day start + optional end). Render each bill with its `day_label` (reuse the suffix logic client-side: `dayLabel(b)` → "20th–23rd"). Gate the add/edit/delete UI behind `user?.role === "admin"`. Follow the structure of `screens/Contacts.tsx` (form card + list cards + ConfirmDialog). Empty state via `EmptyState` (icon `Receipt`).

- [ ] **Step 4** — Add a **Bills** tab to `AdminLayout` only: import `Bills` + `Receipt` icon; add `"bills"` to `Tab`; add `{ id: "bills", label: "Bills", icon: Receipt }`; render `{tab === "bills" && <Bills />}`.

- [ ] **Step 5** — Run test (PASS) + `npm run build`.
- [ ] **Step 6** — Commit: `git add -A && git commit -m "feat(bills): admin Bills screen + nav tab"`

---

## Task 12: Med pickup card in admin Medications screen

**Files:** Modify `frontend/src/screens/Medications.tsx`.

- [ ] **Step 1** — In the admin Medications screen (which already uses `usePersonPicker` → `selected`), add a **"Pack pickup"** `Card` (admin only) above or below the regimen: a cadence `Select` (weekly/biweekly/monthly), a `next_pickup` date `Input type="date"`, and a **Save** button. Load current schedule from `GET /api/med-pickups` (filter by `selected`), prefill the form, and PUT `/api/people/${selected}/med-pickup` via `useApiMutation` (`success: "Pickup schedule saved"`, invalidate `["medPickups"]` and `keys.today`). Use `useQuery({queryKey: keys.medPickups, queryFn: () => api.get<MedPickup[]>("/api/med-pickups")})`.

- [ ] **Step 2** — `npx tsc --noEmit` + `npm run build`.
- [ ] **Step 3** — Commit: `git add -A && git commit -m "feat(pickup): pack-pickup schedule card on admin Medications screen"`

---

## Task 13: Today — countdown + nudges + Picked up

**Files:** Modify `frontend/src/screens/Today.tsx`, `frontend/src/lib/format.ts`; Create `frontend/src/lib/useNow.ts`, `frontend/src/lib/format.test.ts` additions, `frontend/src/screens/Today.test.tsx`.

**Interfaces — Produces:** `Today({ onOpenNotes? })`; `formatCountdown(iso, now?)`; `useNow(ms?)`.

- [ ] **Step 1 — failing tests:** add `formatCountdown` cases to `lib/format.test.ts` (`in 35 min`, `in 2 hr 20 min`, `starting now`, `20 min ago`); create `Today.test.tsx` asserting (mock `/api/today` with `bills_due:[{…day_label:"20th–23rd",name:"Hydro"}]`, `med_pickups_due:[{person_id:1,person_name:"Werner",next_pickup:"2026-06-26"}]`, `new_notes_count:2`, empty appts): the bills nudge ("Hydro"), pickup nudge ("Werner"), and "2 new notes" render; a "Picked up" button shows for `useAuth` admin and not for parent; and all three hide when the arrays are empty / count 0.

- [ ] **Step 2** — Run, expect FAIL.
- [ ] **Step 3** — `lib/format.ts` append `formatCountdown`:

```typescript
export function formatCountdown(iso: string, now: Date = new Date()): string {
  const min = Math.round((new Date(iso).getTime() - now.getTime()) / 60000);
  if (min < 0) return `${Math.abs(min)} min ago`;
  if (min === 0) return "starting now";
  if (min < 60) return `in ${min} min`;
  const hr = Math.floor(min / 60), rem = min % 60;
  return rem ? `in ${hr} hr ${rem} min` : `in ${hr} hr`;
}
```

- [ ] **Step 4** — Create `lib/useNow.ts`:

```typescript
import { useEffect, useState } from "react";
export function useNow(intervalMs = 60000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, intervalMs);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [intervalMs]);
  return now;
}
```

- [ ] **Step 5** — Edit `Today.tsx`:
  - Signature: `export function Today({ onOpenNotes }: { onOpenNotes?: () => void } = {}) {` ; add `const now = useNow();`.
  - Imports: add `Receipt`, `Pill`, `NotebookPen`, `CalendarClock` (as needed) from lucide; `useNow` from `@/lib/useNow`; `formatCountdown` from `../lib/format`; `useApiMutation`, `keys` from `@/api/hooks`; `api` from `../api/client`; `useAuth` from `../lib/auth`; types `BillDue, PickupDue`.
  - In `NextUp`, accept `now: Date` and render a countdown line below the time: amber (`text-highlight`) when `new Date(appt.start) - now <= 60*60000` else `text-muted-foreground`, always showing `formatCountdown(appt.start, now)` with a `CalendarClock` icon (color-paired, never color alone). Pass `now={now}` where `NextUp` is used.
  - After `NextUp`, add three reminder cards (each hidden when empty):
    - **Bills due:** `data.bills_due` → Card titled "Bills due soon", list `{name} · {day_label}{holder ? ` (${holder})` : ""}`.
    - **Pickups:** `data.med_pickups_due` → for each, a row "Pick up {person_name}'s meds · {next_pickup}" with a **"Picked up"** Button shown only when `user?.role === "admin"`, calling `pickup.mutate(person_id)` where `const pickup = useApiMutation((pid:number)=>api.post(`/api/people/${pid}/med-pickup/done`), { success:"Marked picked up", invalidate:[keys.today] });`.
    - **Notes nudge:** when `data.new_notes_count > 0`, a button calling `onOpenNotes` reading "{n} new note(s)".
  - Add `const { user } = useAuth();`.

- [ ] **Step 6** — Run `format.test.ts` + `Today.test.tsx` (PASS); `npx tsc --noEmit` + `npm run build`.
- [ ] **Step 7** — Commit: `git add -A && git commit -m "feat(reminders): Today countdown + bills/pickup/notes nudges + Picked up"`

---

## Task 14: Real-data seed

**Files:** Modify `backend/app/seed.py`; Test `backend/tests/test_seed.py` (update).

**Goal:** Replace all sample data with the family's real baseline. People renamed (slugs kept). Real birthdays, contacts, bills, pickup schedules. Forward-looking real appointments only. No meds (scan flow). Idempotent guards preserved.

- [ ] **Step 1** — Rewrite `backend/app/seed.py`:
  - `_PEOPLE = [("Werner", "dad", "#1f6feb", 0), ("Lise", "mom", "#a855f7", 1)]`
  - Admin user unchanged (from settings).
  - **Birthdays** (guard `if db.scalar(select(Birthday)) is None`): insert all 13 from the family list — name, month, day, year:
    Werner Blanke 4/3/1936 · Lise Blanke 2/8/1941 · Eric Blanke 11/24/1964 · Jill Blanke 7/10/1962 · Sara Blanke 8/18/1994 · Laura Blanke 7/9/1997 · Ann Hédou 11/10/1963 · Emilie Hédou 3/20/1990 · Kélanie Hédou 12/15/1993 · Heidi Manimanakis 4/14/1971 · Mike Manimanakis 8/17/1966 · Ellia Manimanakis 3/30/2003 · Lionel Manimanakis 9/29/2005.
  - **Contacts** (guard `if db.scalar(select(Contact)) is None`): Noriko (in-home foot care) role `other` phone `613-204-3212`; DRUGStore Pharmacy (Stittsville) role `pharmacist` phone `613-831-9277`; keep a generic emergency `Ambulance / 911` role `paramedics` `is_emergency=True` (handy default).
  - **Appointments** (guard `if db.scalar(select(Appointment)) is None`): seed only the recurring/forward-looking real one — Noriko in-home foot care, `for_both=True`, `needs_ride=False`, a near-future date; the past calendar one-offs are intentionally omitted. Keep it minimal — the family adds the rest in-app.
  - **Bills** (guard `if db.scalar(select(Bill)) is None`, import `bills` service): CAA (annual, month 10, day 1); Canada Life (holder "Eric", annual, month 10, day 1); Canada Life (holder "Dad", annual, month 10, day 1); Bell Canada (monthly, day 16); Enercare (monthly, day 11); Enbridge (monthly, day 15, end 19); Hydro (monthly, day 20, end 23); Mastercard (monthly, day 3).
  - **Med pickups** (guard `if db.scalar(select(MedPickup)) is None`, import `med_pickups` service): Lise monthly, Werner biweekly, both `next_pickup` = a near-future placeholder date (e.g. `date.today() + timedelta(days=2)`); the family corrects the exact date in-app.
  - Remove the sample todos/grocery and the sample "Pay bills"/"Cardiology"/"Dr. Lee"/relative-"Mom"-birthday lines.

- [ ] **Step 2** — Update `backend/tests/test_seed.py` to assert the new baseline: two people named Werner & Lise (slugs dad/mom); 13 birthdays present incl. "Lise Blanke" (2/8); bills include "Hydro" with day range 20–23; a pickup schedule exists for each person; seed is idempotent (running twice doesn't duplicate).

- [ ] **Step 3** — Run: `cd backend && .venv/Scripts/python -m pytest tests/test_seed.py -v` (PASS).
- [ ] **Step 4** — Commit: `git add -A && git commit -m "feat(seed): real family baseline (people, birthdays, contacts, bills, pickups)"`

---

## Task 15: Full-suite verification

- [ ] **Step 1** — Backend: `cd backend && .venv/Scripts/python -m pytest -q` (all pass, 0 warnings).
- [ ] **Step 2** — MCP: `PYTHONPATH=backend backend/.venv/Scripts/python -m pytest mcpserver/tests/ -q`.
- [ ] **Step 3** — Frontend: `cd frontend && npm test -- --run && npm run build`.
- [ ] **Step 4** — Migration chain: `cd backend && DATABASE_URL="sqlite+pysqlite:///./_full.db" .venv/Scripts/python -m alembic upgrade head && rm -f _full.db` (reaches `c3d4e5f6a1b2`).
- [ ] **Step 5** — a11y spot-check: parent view at `text-large` — 7-tab bar legible, ≥60px targets; nudges/countdown readable. Record any deviation.
- [ ] **Step 6** — Report final counts (backend / mcp / frontend).

---

## Deploy + reseed (manual phase, after Task 15 is green)

The live DB holds only sample data, so a clean wipe + reseed with the real baseline is safe.

```bash
git push origin ui/modernize-2026
# clean-deploy the working tree (preserves atlas .env; builds before swapping):
git archive --format=tar ui/modernize-2026 | ssh soadmin@100.110.190.10 'rm -rf /tmp/fh-stage && mkdir -p /tmp/fh-stage && tar xf - -C /tmp/fh-stage'
ssh soadmin@100.110.190.10 'set -e; cd /opt/stacks/family-hub; cp -a .env /tmp/fh.env.bak; rm -rf frontend backend mcpserver docs; cp -a /tmp/fh-stage/. ./; test -s .env; docker compose down; docker volume rm family-hub_pgdata; docker compose up -d --build; rm -rf /tmp/fh-stage'
# wait for db healthy + api up, then reseed the real baseline:
ssh soadmin@100.110.190.10 'cd /opt/stacks/family-hub && docker compose exec -T api python -m app.seed'
```
Verify: `docker compose ps`; `docker compose logs api --since 3m` shows migrations chaining to `c3d4e5f6a1b2` and "Application startup complete"; `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8080/` → 200; `docker exec family-hub-db-1 psql -U familyhub -d familyhub -c "select name,month,day from birthdays order by month,day;"` shows the 13 real birthdays.

> **Note on `docker volume rm`:** the volume name may be `family-hub_pgdata` or `familyhub_pgdata` depending on compose project name — confirm with `docker volume ls` first. Only the **pgdata** volume is dropped; **medphotos** is left intact.
