# Per-person Notes + Today Reminders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add per-person Notes (a flat note wall per Mom/Dad, posted by anyone, deletable by author-or-admin, also exposed over MCP) and in-app Today reminders (client-side appointment countdown + a server-driven passive time-of-day med banner + a "new notes" nudge).

**Architecture:** Backend follows the existing model → schema → service → router → migration chain, with the service layer shared by REST and MCP. Notes are a new `notes` table keyed by `person_id` (subject) and `author_user_id` (author). Reminders add a `today_reminders()` helper merged into the `/today` response (no signature change to `today_rollup`, so the MCP `get_today` tool is untouched). The frontend adds a `Notes` screen (reusing `usePersonPicker`), a `Notes` tab on both role shells, and enriches `Today`.

**Tech Stack:** FastAPI + SQLAlchemy 2.0 (Mapped/mapped_column) + Alembic + Pydantic v2; FastMCP for MCP; React + TanStack Query + Tailwind/shadcn + framer-motion + Vitest; pytest.

## Global Constraints

- **Shared service layer** — REST routers and MCP tools both call `app/services/*`; never duplicate logic.
- **ORM-level defaults, no `server_default`** — project-wide convention (matches Contacts/Medication).
- **Timestamps** — store naive-UTC via `datetime.now(UTC).replace(tzinfo=None)` (the `_now` pattern).
- **App timezone** — slot/“today” computed from `get_settings().app_timezone` (default `America/Toronto`). Notes "recent" cutoff uses UTC (matches stored `created_at`).
- **Clinical boundary** — meds stay read-only regimen data; the med banner writes nothing, does no dose math, only lists name+dose for the current slot.
- **a11y / Bright Care** — 60px touch targets, font-scale safe; person color always paired with the name (`PersonBadge`); urgency never by color alone (always with countdown text); use `EmptyState`/`Skeleton`/`useApiMutation` (which toasts errors) like mature screens.
- **Med slot boundaries** — morning `hour < 12`, noon `12–15`, evening `16–19`, bedtime `>= 20`.
- **Note validation** — body trimmed; non-empty; max **2000** chars; enforced in the service so REST and MCP share it.
- **Test bar** — keep backend, `mcpserver`, and frontend suites green, 0 warnings. Backend tests run from `backend/`; MCP tests from repo root with `PYTHONPATH=backend`.

**Command reference (Windows / git-bash):**
- Backend service/API tests: `cd backend && .venv/Scripts/python -m pytest tests/<file> -v`
- MCP tests: `PYTHONPATH=backend backend/.venv/Scripts/python -m pytest mcpserver/tests/<file> -v`
- Frontend test: `cd frontend && npm test -- <path>`
- Frontend build: `cd frontend && npm run build`

---

## Task 1: Note model + notes service

**Files:**
- Create: `backend/app/models/note.py`
- Create: `backend/app/services/notes.py`
- Test: `backend/tests/test_notes_service.py`
- Modify: `backend/app/models/__init__.py` (register the new model for metadata)

**Interfaces:**
- Produces:
  - `app.models.note.Note` (table `notes`), `app.models.note.MAX_NOTE_LEN = 2000`
  - `notes.NoteError(ValueError)`
  - `notes.list_for_person(db, person_id: int) -> list[dict]` — dict keys: `id, person_id, author_user_id, author_name, body, created_at`; newest-first
  - `notes.create(db, *, person_id: int, author_id: int, body: str) -> dict` (same dict shape); raises `NoteError`
  - `notes.delete(db, *, note_id: int, requester_id: int, requester_role: str) -> str` — returns `"deleted" | "not_found" | "forbidden"`
  - `notes.count_recent(db, *, since: datetime) -> int`

- [ ] **Step 1: Write the failing service tests**

Create `backend/tests/test_notes_service.py`:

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
    assert rows[0]["author_name"] == "Mom"          # resolved author display name
    assert rows[0]["person_id"] == p.id


def test_create_trims_and_rejects_empty(db):
    p, admin, _ = _seed(db)
    out = notes.create(db, person_id=p.id, author_id=admin.id, body="  hi  ")
    assert out["body"] == "hi"                        # trimmed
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
    cutoff = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=24)
    assert notes.count_recent(db, since=cutoff) == 1
    future = datetime.now(UTC).replace(tzinfo=None) + timedelta(hours=1)
    assert notes.count_recent(db, since=future) == 0
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_notes_service.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'app.models.note'` / `app.services.notes`.

- [ ] **Step 3: Create the model**

Create `backend/app/models/note.py`:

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

- [ ] **Step 4: Register the model**

In `backend/app/models/__init__.py`, add an import so `Base.metadata` sees the table. Match the existing style in that file (a list of `from app.models.X import ...`). Add:

```python
from app.models.note import Note  # noqa: F401
```

(If the file imports modules rather than names, add `from app.models import note  # noqa: F401` in the matching style instead.)

- [ ] **Step 5: Create the service**

Create `backend/app/services/notes.py`:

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
    return {
        "id": n.id,
        "person_id": n.person_id,
        "author_user_id": n.author_user_id,
        "author_name": author_name,
        "body": n.body,
        "created_at": n.created_at,
    }


def list_for_person(db: Session, person_id: int) -> list[dict]:
    rows = db.execute(
        select(Note, User.display_name)
        .join(User, User.id == Note.author_user_id)
        .where(Note.person_id == person_id)
        .order_by(Note.created_at.desc(), Note.id.desc())
    ).all()
    return [_to_dict(n, author_name) for n, author_name in rows]


def create(db: Session, *, person_id: int, author_id: int, body: str) -> dict:
    clean = _clean_body(body)
    n = Note(person_id=person_id, author_user_id=author_id, body=clean)
    db.add(n)
    db.commit()
    db.refresh(n)
    author_name = db.get(User, author_id).display_name
    return _to_dict(n, author_name)


def delete(db: Session, *, note_id: int, requester_id: int, requester_role: str) -> str:
    n = db.get(Note, note_id)
    if n is None:
        return "not_found"
    if requester_role != "admin" and n.author_user_id != requester_id:
        return "forbidden"
    db.delete(n)
    db.commit()
    return "deleted"


def count_recent(db: Session, *, since: datetime) -> int:
    return db.scalar(select(func.count()).select_from(Note).where(Note.created_at >= since)) or 0
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_notes_service.py -v`
Expected: PASS (6 tests).

- [ ] **Step 7: Commit**

```bash
git add backend/app/models/note.py backend/app/services/notes.py backend/app/models/__init__.py backend/tests/test_notes_service.py
git commit -m "feat(notes): Note model + validated notes service"
```

---

## Task 2: Alembic migration for the notes table

**Files:**
- Create: `backend/migrations/versions/a1b2c3d4e5f6_notes_table.py`

**Interfaces:**
- Consumes: head revision `636c8194274e` (from Task 0 baseline). Produces new head `a1b2c3d4e5f6`.

- [ ] **Step 1: Write the migration**

Create `backend/migrations/versions/a1b2c3d4e5f6_notes_table.py`:

```python
"""notes table

Revision ID: a1b2c3d4e5f6
Revises: 636c8194274e
Create Date: 2026-06-24 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "636c8194274e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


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

- [ ] **Step 2: Verify the migration chains and applies (throwaway sqlite)**

Run:
```bash
cd backend && DATABASE_URL="sqlite+pysqlite:///./_migcheck.db" .venv/Scripts/python -m alembic upgrade head && DATABASE_URL="sqlite+pysqlite:///./_migcheck.db" .venv/Scripts/python -m alembic downgrade -1 && rm -f _migcheck.db
```
Expected: `Running upgrade 636c8194274e -> a1b2c3d4e5f6, notes table` then a clean downgrade, no errors.

- [ ] **Step 3: Confirm single head**

Run: `cd backend && .venv/Scripts/python -m alembic heads`
Expected: exactly one head — `a1b2c3d4e5f6 (head)`.

- [ ] **Step 4: Commit**

```bash
git add backend/migrations/versions/a1b2c3d4e5f6_notes_table.py
git commit -m "feat(notes): alembic migration for notes table"
```

---

## Task 3: Notes schema + router + registration

**Files:**
- Create: `backend/app/schemas/note.py`
- Create: `backend/app/routers/notes.py`
- Modify: `backend/app/main.py` (import + `include_router`)
- Test: `backend/tests/test_notes_api.py`

**Interfaces:**
- Consumes: `notes` service (Task 1).
- Produces REST endpoints:
  - `GET /api/people/{pid}/notes` → `list[NoteOut]` (any authenticated user)
  - `POST /api/people/{pid}/notes` body `NoteIn{body}` → `NoteOut` (any authenticated user; author = current user); 422 on invalid body
  - `DELETE /api/notes/{note_id}` → `{ok: true}`; 403 if not author/admin; 404 if missing

- [ ] **Step 1: Write the failing API tests**

Create `backend/tests/test_notes_api.py` (uses the `env`/`_login` TestClient pattern from `test_contacts_api.py`):

```python
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth, people
import app.models  # noqa: F401


@pytest.fixture()
def env():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    db = TS()
    auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    auth.create_user(db, username="mom", password="pw", display_name="Mom", role="parent")
    auth.create_user(db, username="dad", password="pw", display_name="Dad", role="parent")
    people.create_person(db, name="Mom", slug="mom", color="#a855f7")
    db.close()

    def override():
        s = TS()
        try:
            yield s
        finally:
            s.close()

    _app.dependency_overrides[get_db] = override
    yield TestClient(_app)
    _app.dependency_overrides.clear()


def _login(c, u):
    c.post("/api/auth/login", json={"username": u, "password": "pw"})


def test_parent_can_post_and_list(env):
    _login(env, "mom")
    r = env.post("/api/people/1/notes", json={"body": "Picked up groceries"})
    assert r.status_code == 200
    assert r.json()["author_name"] == "Mom"
    got = env.get("/api/people/1/notes")
    assert got.status_code == 200 and got.json()[0]["body"] == "Picked up groceries"


def test_empty_body_rejected(env):
    _login(env, "mom")
    assert env.post("/api/people/1/notes", json={"body": "   "}).status_code == 422


def test_other_parent_cannot_delete(env):
    _login(env, "mom")
    nid = env.post("/api/people/1/notes", json={"body": "mine"}).json()["id"]
    env.post("/api/auth/logout")
    _login(env, "dad")
    assert env.delete(f"/api/notes/{nid}").status_code == 403


def test_admin_can_delete_any(env):
    _login(env, "mom")
    nid = env.post("/api/people/1/notes", json={"body": "mine"}).json()["id"]
    env.post("/api/auth/logout")
    _login(env, "admin")
    assert env.delete(f"/api/notes/{nid}").status_code == 200
    assert env.delete(f"/api/notes/{nid}").status_code == 404  # already gone
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_notes_api.py -v`
Expected: FAIL — 404 on `/api/people/1/notes` (route not registered).

- [ ] **Step 3: Create the schema**

Create `backend/app/schemas/note.py`:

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

- [ ] **Step 4: Create the router**

Create `backend/app/routers/notes.py`:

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
    result = svc.delete(db, note_id=note_id, requester_id=user.id, requester_role=user.role)
    if result == "not_found":
        raise HTTPException(status_code=404, detail="Note not found")
    if result == "forbidden":
        raise HTTPException(status_code=403, detail="You can only delete your own notes")
    return {"ok": True}
```

- [ ] **Step 5: Register the router**

In `backend/app/main.py`, add `notes` to the existing import line `from app.routers import (...)` and add (next to the other `include_router` lines):

```python
app.include_router(notes.router)
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_notes_api.py -v`
Expected: PASS (4 tests).

- [ ] **Step 7: Commit**

```bash
git add backend/app/schemas/note.py backend/app/routers/notes.py backend/app/main.py backend/tests/test_notes_api.py
git commit -m "feat(notes): REST router (list/post/delete) with author-or-admin delete"
```

---

## Task 4: MCP note tools

**Files:**
- Modify: `mcpserver/tools_read.py` (add `familyhub_list_notes`)
- Modify: `mcpserver/tools_write.py` (add `familyhub_add_note`)
- Test: `mcpserver/tests/test_tools_notes.py`

**Interfaces:**
- Consumes: `notes` service (Task 1), `mcpserver.context.resolve_person`, `mcpserver.context.admin_user_id`.
- Produces MCP tools: `familyhub_list_notes(person) -> dict`, `familyhub_add_note(person, body) -> dict`.

- [ ] **Step 1: Write the failing MCP tests**

Create `mcpserver/tests/test_tools_notes.py` (mirrors the `wired` fixture in `test_tools_write.py`):

```python
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
import app.db as appdb
import mcpserver.context as ctx
from app.db import Base
from app.services import auth, people
import app.models  # noqa: F401
from mcpserver import tools_read, tools_write


@pytest.fixture()
def wired(monkeypatch):
    engine = create_engine("sqlite+pysqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    monkeypatch.setattr(appdb, "SessionLocal", TS)
    monkeypatch.setattr(ctx, "SessionLocal", TS)
    monkeypatch.setenv("ADMIN_USERNAME", "admin")
    from app.config import get_settings
    get_settings.cache_clear()
    db = TS()
    auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    db.close()
    return TS


def test_add_then_list_note(wired):
    add = tools_write.familyhub_add_note(person="Dad", body="Refill due Friday")
    assert "note_id" in add and "Dad" in add["summary"]
    listed = tools_read.familyhub_list_notes(person="Dad")
    assert listed["notes"][0]["body"] == "Refill due Friday"
    assert listed["notes"][0]["author"] == "Admin"


def test_add_note_rejects_empty(wired):
    res = tools_write.familyhub_add_note(person="Dad", body="   ")
    assert "error" in res
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `PYTHONPATH=backend backend/.venv/Scripts/python -m pytest mcpserver/tests/test_tools_notes.py -v`
Expected: FAIL — `module 'mcpserver.tools_write' has no attribute 'familyhub_add_note'`.

- [ ] **Step 3: Add the read tool**

In `mcpserver/tools_read.py`: add `notes as notes_svc` to the existing `from app.services import ...` line, then append:

```python
@mcp.tool(annotations={"readOnlyHint": True})
def familyhub_list_notes(person: str) -> dict:
    """List the shared notes about a person (newest first)."""
    with session() as db:
        p = resolve_person(db, person)
        rows = notes_svc.list_for_person(db, p.id)
        out = [
            {"author": r["author_name"], "body": r["body"], "at": r["created_at"].isoformat()}
            for r in rows
        ]
        return {"person": p.name, "notes": out, "summary": f"{len(out)} note(s) about {p.name}."}
```

- [ ] **Step 4: Add the write tool**

In `mcpserver/tools_write.py`: add `notes as notes_svc` to the existing `from app.services import ...` line (and ensure `admin_user_id` is in the `from mcpserver.context import ...` line — it already is), then append:

```python
@mcp.tool()
def familyhub_add_note(person: str, body: str) -> dict:
    """Add a shared note about a person (dad or mom). The note is attributed to the admin account."""
    with session() as db:
        p = resolve_person(db, person)
        try:
            n = notes_svc.create(db, person_id=p.id, author_id=admin_user_id(db), body=body)
        except notes_svc.NoteError as e:
            return {"error": str(e)}
        return {"note_id": n["id"], "summary": f"Added a note about {p.name}."}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `PYTHONPATH=backend backend/.venv/Scripts/python -m pytest mcpserver/tests/test_tools_notes.py -v`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add mcpserver/tools_read.py mcpserver/tools_write.py mcpserver/tests/test_tools_notes.py
git commit -m "feat(notes): MCP list_notes / add_note tools over shared service"
```

---

## Task 5: Reminders service — due meds + slot + rollup helper

**Files:**
- Modify: `backend/app/services/medications.py` (add `due_in_slot`)
- Modify: `backend/app/services/today.py` (add `current_slot`, `today_reminders`)
- Test: `backend/tests/test_today_reminders.py`

**Interfaces:**
- Consumes: `notes.count_recent` (Task 1), `Medication`, `Person`.
- Produces:
  - `medications.due_in_slot(db, slot: str) -> list[dict]` — keys `person_id, person_name, name, dose`; active, non-PRN, in slot; ordered by person sort then name
  - `today.current_slot(now: datetime) -> str`
  - `today.today_reminders(db, *, now: datetime) -> dict` — keys `current_med_slot: str, due_meds: list[dict], new_notes_count: int`

- [ ] **Step 1: Write the failing tests**

Create `backend/tests/test_today_reminders.py`:

```python
from datetime import datetime
from app.services import today, medications, people, auth, notes


def test_current_slot_boundaries():
    f = today.current_slot
    assert f(datetime(2026, 6, 24, 11, 59)) == "morning"
    assert f(datetime(2026, 6, 24, 12, 0)) == "noon"
    assert f(datetime(2026, 6, 24, 15, 59)) == "noon"
    assert f(datetime(2026, 6, 24, 16, 0)) == "evening"
    assert f(datetime(2026, 6, 24, 19, 59)) == "evening"
    assert f(datetime(2026, 6, 24, 20, 0)) == "bedtime"


def test_due_in_slot_excludes_prn_and_inactive(db):
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    admin = auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    medications.add_med(db, person_id=p.id, name="Amlodipine", dose="5 mg", slot="morning", recorded_by=admin.id)
    medications.add_med(db, person_id=p.id, name="Tylenol", dose="500 mg", slot="morning", prn=True, recorded_by=admin.id)
    stopped = medications.add_med(db, person_id=p.id, name="Old", dose="1", slot="morning", recorded_by=admin.id)
    medications.stop_med(db, medication_id=stopped.id, recorded_by=admin.id)
    due = medications.due_in_slot(db, "morning")
    assert [d["name"] for d in due] == ["Amlodipine"]
    assert due[0]["person_name"] == "Dad" and due[0]["dose"] == "5 mg"


def test_today_reminders_shape(db):
    p = people.create_person(db, name="Mom", slug="mom", color="#a855f7")
    admin = auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    medications.add_med(db, person_id=p.id, name="Vitamin D", dose="1", slot="noon", recorded_by=admin.id)
    notes.create(db, person_id=p.id, author_id=admin.id, body="hi")
    out = today.today_reminders(db, now=datetime(2026, 6, 24, 13, 0))
    assert out["current_med_slot"] == "noon"
    assert [d["name"] for d in out["due_meds"]] == ["Vitamin D"]
    assert out["new_notes_count"] == 1
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_today_reminders.py -v`
Expected: FAIL — `module 'app.services.today' has no attribute 'current_slot'`.

- [ ] **Step 3: Add `due_in_slot` to the medications service**

In `backend/app/services/medications.py`: add `Person` to imports and append the helper:

```python
from app.models.person import Person  # add near the top with the other model imports


def due_in_slot(db: Session, slot: str) -> list[dict]:
    rows = db.execute(
        select(Medication, Person)
        .join(Person, Person.id == Medication.person_id)
        .where(Medication.slot == slot, Medication.active.is_(True), Medication.prn.is_(False))
        .order_by(Person.sort_order, Medication.name)
    ).all()
    return [
        {"person_id": p.id, "person_name": p.name, "name": m.name, "dose": m.dose}
        for m, p in rows
    ]
```

- [ ] **Step 4: Add `current_slot` and `today_reminders` to the today service**

In `backend/app/services/today.py`: update the imports and append the helpers.

Change the datetime import line to include `UTC`:
```python
from datetime import date, datetime, time, timedelta, UTC
```
Change the services import line to add `medications, notes`:
```python
from app.services import appointments, todos, birthdays, medications, notes
```
Append:
```python
def current_slot(now: datetime) -> str:
    h = now.hour
    if h < 12:
        return "morning"
    if h < 16:
        return "noon"
    if h < 20:
        return "evening"
    return "bedtime"


def today_reminders(db: Session, *, now: datetime) -> dict:
    cutoff = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=24)
    return {
        "current_med_slot": current_slot(now),
        "due_meds": medications.due_in_slot(db, current_slot(now)),
        "new_notes_count": notes.count_recent(db, since=cutoff),
    }
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_today_reminders.py -v`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add backend/app/services/medications.py backend/app/services/today.py backend/tests/test_today_reminders.py
git commit -m "feat(reminders): due-meds-by-slot + today_reminders rollup helper"
```

---

## Task 6: Extend the /today response

**Files:**
- Modify: `backend/app/schemas/today.py` (add `DueMedOut`, extend `TodayOut`)
- Modify: `backend/app/routers/today.py` (merge reminders into the response)
- Test: `backend/tests/test_today_api.py`

**Interfaces:**
- Consumes: `today.today_rollup`, `today.today_reminders` (Task 5).
- Produces: `GET /api/today` now also returns `current_med_slot: str`, `due_meds: list[DueMedOut]`, `new_notes_count: int`.

- [ ] **Step 1: Write the failing API test**

Create `backend/tests/test_today_api.py`:

```python
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth
import app.models  # noqa: F401


@pytest.fixture()
def env():
    engine = create_engine("sqlite+pysqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    db = TS()
    auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    db.close()

    def override():
        s = TS()
        try:
            yield s
        finally:
            s.close()

    _app.dependency_overrides[get_db] = override
    yield TestClient(_app)
    _app.dependency_overrides.clear()


def test_today_includes_reminder_fields(env):
    env.post("/api/auth/login", json={"username": "admin", "password": "pw"})
    r = env.get("/api/today")
    assert r.status_code == 200
    body = r.json()
    assert body["current_med_slot"] in ("morning", "noon", "evening", "bedtime")
    assert body["due_meds"] == []            # no meds seeded
    assert body["new_notes_count"] == 0
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_today_api.py -v`
Expected: FAIL — `KeyError`/validation: `current_med_slot` missing from response.

- [ ] **Step 3: Extend the schema**

In `backend/app/schemas/today.py`, add the `DueMedOut` model and the three fields on `TodayOut`:

```python
class DueMedOut(BaseModel):
    person_id: int
    person_name: str
    name: str
    dose: str


class TodayOut(BaseModel):
    appointments: list[OccurrenceOut]
    rides_today: list[OccurrenceOut]
    open_todos: list[TodoOut]
    upcoming_birthdays: list[UpcomingOut]
    current_med_slot: str
    due_meds: list[DueMedOut]
    new_notes_count: int
```

- [ ] **Step 4: Merge reminders in the router**

In `backend/app/routers/today.py`, add a naive-local-now helper and merge both rollups. Replace the `today` handler:

```python
def _local_now() -> datetime:
    return datetime.now(UTC).astimezone(ZoneInfo(get_settings().app_timezone)).replace(tzinfo=None)


@router.get("/today", response_model=TodayOut)
def today(db: Session = Depends(get_db), _=Depends(current_user)):
    now = _local_now()
    roll = svc.today_rollup(db, today=now.date())
    rem = svc.today_reminders(db, now=now)
    return {**roll, **rem}
```

(`datetime`, `UTC`, `ZoneInfo`, and `get_settings` are already imported in this file.)

- [ ] **Step 5: Run the test + the today reminders test to verify they pass**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_today_api.py tests/test_today_reminders.py -v`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/app/schemas/today.py backend/app/routers/today.py backend/tests/test_today_api.py
git commit -m "feat(reminders): surface current_med_slot/due_meds/new_notes_count on /today"
```

---

## Task 7: Frontend types + notes query hook

**Files:**
- Modify: `frontend/src/api/types.ts` (add `Note`, `DueMed`; extend `TodayData`)
- Modify: `frontend/src/api/hooks.ts` (add `keys.notes`, `useNotes`)

**Interfaces:**
- Produces: `Note`, `DueMed` types; `TodayData` with `current_med_slot`, `due_meds`, `new_notes_count`; `keys.notes(personId)`, `useNotes(personId)`.

- [ ] **Step 1: Extend types**

In `frontend/src/api/types.ts`, add:

```typescript
export interface Note {
  id: number;
  person_id: number;
  author_user_id: number;
  author_name: string;
  body: string;
  created_at: string;
}
export interface DueMed {
  person_id: number;
  person_name: string;
  name: string;
  dose: string;
}
```

And extend `TodayData`:

```typescript
export interface TodayData {
  appointments: Occurrence[];
  rides_today: Occurrence[];
  open_todos: Todo[];
  upcoming_birthdays: Upcoming[];
  current_med_slot: string;
  due_meds: DueMed[];
  new_notes_count: number;
}
```

- [ ] **Step 2: Add the notes key + hook**

In `frontend/src/api/hooks.ts`: add `Note` to the type import (`import type { Note, TodayData } from "./types";`), add a `notes` key, and a `useNotes` hook:

```typescript
// inside `keys`:
  notes: (personId: number) => ["notes", personId] as const,
```

```typescript
export function useNotes(personId: number | null) {
  return useQuery({
    queryKey: keys.notes(personId ?? 0),
    queryFn: () => api.get<Note[]>(`/api/people/${personId}/notes`),
    enabled: personId != null,
  });
}
```

- [ ] **Step 3: Typecheck**

Run: `cd frontend && npx tsc --noEmit`
Expected: no errors. (TodayData consumers in `Today.tsx` still compile — the new fields are additive.)

- [ ] **Step 4: Commit**

```bash
git add frontend/src/api/types.ts frontend/src/api/hooks.ts
git commit -m "feat(notes): frontend types + useNotes query hook"
```

---

## Task 8: Notes screen

**Files:**
- Create: `frontend/src/screens/Notes.tsx`
- Test: `frontend/src/screens/Notes.test.tsx`

**Interfaces:**
- Consumes: `usePersonPicker`, `useNotes`, `useApiMutation`, `useAuth`, `keys.notes`, `api`.
- Produces: `Notes` component (default tab content for the new nav tab).

- [ ] **Step 1: Write the failing screen test**

Create `frontend/src/screens/Notes.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor } from "../test/utils";
import { Notes } from "./Notes";
import { api } from "../api/client";
import * as auth from "../lib/auth";

vi.mock("../api/client");

beforeEach(() => {
  (api.get as any) = vi.fn(async (path: string) => {
    if (path === "/api/people") return [{ id: 1, name: "Mom", slug: "mom", color: "#a855f7" }];
    if (path.startsWith("/api/people/1/notes"))
      return [
        { id: 7, person_id: 1, author_user_id: 2, author_name: "Mom", body: "Ate lunch", created_at: "2026-06-24T12:00:00" },
        { id: 8, person_id: 1, author_user_id: 9, author_name: "Admin", body: "Refill Friday", created_at: "2026-06-24T09:00:00" },
      ];
    return [];
  });
});

describe("Notes", () => {
  it("shows notes for the selected person with author, and a delete only on own notes", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 2, role: "parent" } } as any);
    render(<Notes />);
    await waitFor(() => screen.getByText("Ate lunch"));
    expect(screen.getByText("Refill Friday")).toBeTruthy();
    expect(screen.getByText(/Mom/)).toBeTruthy();
    // own note (author_user_id 2 === user 2) is deletable; the other is not
    expect(screen.getByRole("button", { name: /delete note: ate lunch/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /delete note: refill friday/i })).toBeNull();
  });

  it("admin can delete any note", async () => {
    vi.spyOn(auth, "useAuth").mockReturnValue({ user: { id: 99, role: "admin" } } as any);
    render(<Notes />);
    await waitFor(() => screen.getByText("Refill Friday"));
    expect(screen.getByRole("button", { name: /delete note: refill friday/i })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd frontend && npm test -- src/screens/Notes.test.tsx`
Expected: FAIL — cannot resolve `./Notes`.

- [ ] **Step 3: Create the screen**

Create `frontend/src/screens/Notes.tsx`:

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

  const add = useApiMutation(
    (body: string) => api.post(`/api/people/${selected}/notes`, { body }),
    { success: "Note added", invalidate: [keys.notes(selected ?? 0)], onDone: () => setDraft("") },
  );
  const remove = useApiMutation((n: Note) => api.delete(`/api/notes/${n.id}`), {
    success: "Note removed",
    invalidate: [keys.notes(selected ?? 0)],
  });

  const canDelete = (n: Note) => user?.role === "admin" || user?.id === n.author_user_id;
  const submit = () => {
    if (draft.trim()) add.mutate(draft);
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Notes</h2>
      {picker}

      <Card className="flex max-w-2xl flex-col gap-3 p-5">
        <Textarea
          placeholder="Leave a note…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="New note"
          rows={3}
          maxLength={2000}
        />
        <Button className="self-end" onClick={submit} disabled={add.isPending || !draft.trim()}>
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
              <span>
                <span className="font-semibold">{n.author_name}</span> · {formatRelative(n.created_at)}
              </span>
              {canDelete(n) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => remove.mutate(n)}
                  aria-label={`Delete note: ${n.body}`}
                >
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

- [ ] **Step 4: Add `formatRelative` to format.ts**

In `frontend/src/lib/format.ts`, append:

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

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd frontend && npm test -- src/screens/Notes.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add frontend/src/screens/Notes.tsx frontend/src/screens/Notes.test.tsx frontend/src/lib/format.ts
git commit -m "feat(notes): Notes screen with person picker, post, and author-or-admin delete"
```

---

## Task 9: Add the Notes tab to both shells

**Files:**
- Modify: `frontend/src/parent/ParentLayout.tsx`
- Modify: `frontend/src/admin/AdminLayout.tsx`

**Interfaces:**
- Consumes: `Notes` screen (Task 8).
- Produces: a `notes` tab in both navs; `Today` receives an `onOpenNotes` callback (used in Task 11).

- [ ] **Step 1: Wire the parent shell**

In `frontend/src/parent/ParentLayout.tsx`:
- Add `NotebookPen` to the lucide import.
- Add `Notes` import: `import { Notes } from "../screens/Notes";`
- Add `"notes"` to the `Tab` type union.
- Add `{ id: "notes", label: "Notes", icon: NotebookPen }` to the end of `TABS`.
- Render it and pass the callback to `Today`:

```tsx
{tab === "today" && <Today onOpenNotes={() => setTab("notes")} />}
```
```tsx
{tab === "notes" && <Notes />}
```

- [ ] **Step 2: Wire the admin shell**

In `frontend/src/admin/AdminLayout.tsx`:
- Add `NotebookPen` to the lucide import.
- Add `import { Notes } from "../screens/Notes";`
- Add `"notes"` to the `Tab` type union.
- Add `{ id: "notes", label: "Notes", icon: NotebookPen }` to the end of `TABS`.
- Render it, and pass the callback to `Today`:

```tsx
{tab === "today" && <Today onOpenNotes={() => setTab("notes")} />}
```
```tsx
{tab === "notes" && <Notes />}
```

- [ ] **Step 3: Build to verify wiring + 7-tab parent bar compiles**

Run: `cd frontend && npm run build`
Expected: build succeeds.

- [ ] **Step 4: Manual a11y check (touch targets at large scale)**

Run the app (`cd frontend && npm run dev`), open the parent view, toggle "Larger" text. Confirm the 7-tab bottom bar still shows all tabs with ≥60px-tall touch targets and legible labels (they wrap to icon+label, not truncated to nothing). Note any issue; if the bar is too cramped at large scale, reduce label to icon-only under a width threshold (acceptable deviation — record it).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/parent/ParentLayout.tsx frontend/src/admin/AdminLayout.tsx
git commit -m "feat(notes): add Notes tab to parent and admin shells"
```

---

## Task 10: Countdown formatter + useNow hook

**Files:**
- Modify: `frontend/src/lib/format.ts` (add `formatCountdown`)
- Create: `frontend/src/lib/useNow.ts`
- Test: `frontend/src/lib/format.test.ts` (extend existing)

**Interfaces:**
- Produces: `formatCountdown(iso: string, now?: Date) -> string`; `useNow(intervalMs?) -> Date`.

- [ ] **Step 1: Write the failing formatter tests**

Append to `frontend/src/lib/format.test.ts`:

```typescript
import { formatCountdown } from "./format";

describe("formatCountdown", () => {
  const now = new Date("2026-06-24T12:00:00");
  it("future within the hour", () => {
    expect(formatCountdown("2026-06-24T12:35:00", now)).toBe("in 35 min");
  });
  it("future over an hour", () => {
    expect(formatCountdown("2026-06-24T14:20:00", now)).toBe("in 2 hr 20 min");
  });
  it("now", () => {
    expect(formatCountdown("2026-06-24T12:00:00", now)).toBe("starting now");
  });
  it("past", () => {
    expect(formatCountdown("2026-06-24T11:40:00", now)).toBe("20 min ago");
  });
});
```

(If `format.test.ts` lacks `describe/it/expect` imports, add `import { describe, it, expect } from "vitest";` at the top.)

- [ ] **Step 2: Run to verify it fails**

Run: `cd frontend && npm test -- src/lib/format.test.ts`
Expected: FAIL — `formatCountdown is not a function`.

- [ ] **Step 3: Implement the formatter**

Append to `frontend/src/lib/format.ts`:

```typescript
export function formatCountdown(iso: string, now: Date = new Date()): string {
  const target = new Date(iso);
  const min = Math.round((target.getTime() - now.getTime()) / 60000);
  if (min < 0) return `${Math.abs(min)} min ago`;
  if (min === 0) return "starting now";
  if (min < 60) return `in ${min} min`;
  const hr = Math.floor(min / 60);
  const rem = min % 60;
  return rem ? `in ${hr} hr ${rem} min` : `in ${hr} hr`;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `cd frontend && npm test -- src/lib/format.test.ts`
Expected: PASS.

- [ ] **Step 5: Create the useNow hook**

Create `frontend/src/lib/useNow.ts`:

```typescript
import { useEffect, useState } from "react";

/** A `Date` that re-renders the caller once a minute and whenever the tab regains focus. */
export function useNow(intervalMs = 60000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, intervalMs);
    const onVisible = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
  return now;
}
```

- [ ] **Step 6: Commit**

```bash
git add frontend/src/lib/format.ts frontend/src/lib/format.test.ts frontend/src/lib/useNow.ts
git commit -m "feat(reminders): formatCountdown + useNow hook"
```

---

## Task 11: Enrich Today — countdown, med banner, notes nudge

**Files:**
- Modify: `frontend/src/screens/Today.tsx`
- Test: `frontend/src/screens/Today.test.tsx` (create)

**Interfaces:**
- Consumes: `useToday` (now returns reminder fields), `useNow`, `formatCountdown`, `DueMed`.
- Produces: `Today` accepts `{ onOpenNotes?: () => void }`; renders a countdown on the Next-up card (amber within 60 min, always with text), a passive med banner from `due_meds`, and a notes nudge from `new_notes_count`.

- [ ] **Step 1: Write the failing Today test**

Create `frontend/src/screens/Today.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithClient as render, screen, waitFor } from "../test/utils";
import { Today } from "./Today";
import { api } from "../api/client";

vi.mock("../api/client");

const base = {
  appointments: [],
  rides_today: [],
  open_todos: [],
  upcoming_birthdays: [],
  current_med_slot: "morning",
  due_meds: [{ person_id: 1, person_name: "Mom", name: "Amlodipine", dose: "5 mg" }],
  new_notes_count: 2,
};

beforeEach(() => {
  (api.get as any) = vi.fn(async (path: string) => {
    if (path === "/api/people") return [{ id: 1, name: "Mom", slug: "mom", color: "#a855f7" }];
    if (path === "/api/today") return base;
    return [];
  });
});

describe("Today reminders", () => {
  it("shows the med banner for the current slot and a notes nudge", async () => {
    render(<Today />);
    await waitFor(() => screen.getByText(/Morning meds/i));
    expect(screen.getByText(/Amlodipine/)).toBeTruthy();
    expect(screen.getByText(/2 new notes/i)).toBeTruthy();
  });

  it("hides the med banner when nothing is due", async () => {
    (api.get as any) = vi.fn(async (path: string) =>
      path === "/api/today" ? { ...base, due_meds: [], new_notes_count: 0 } : path === "/api/people" ? [] : [],
    );
    render(<Today />);
    await waitFor(() => screen.getByText(/Good (morning|afternoon|evening)/i));
    expect(screen.queryByText(/meds/i)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd frontend && npm test -- src/screens/Today.test.tsx`
Expected: FAIL — no "Morning meds" / "new notes" text yet.

- [ ] **Step 3: Implement the Today enrichments**

Edit `frontend/src/screens/Today.tsx`:

(a) Update imports — add icons and helpers:
```tsx
import { CalendarClock, Car, ListTodo, Cake, MapPin, Pill, NotebookPen } from "lucide-react";
import { useNow } from "@/lib/useNow";
import { formatTime, formatCountdown } from "../lib/format";
import type { DueMed } from "../api/types";
```

(b) Change the signature to accept the callback and compute `now`:
```tsx
export function Today({ onOpenNotes }: { onOpenNotes?: () => void } = {}) {
  const { data, isLoading } = useToday();
  const { map } = usePeopleMap();
  const now = useNow();

  if (isLoading || !data) return <TodaySkeleton />;
```

(c) Pass `now` into `NextUp` (next to the existing `appt`/`person` props):
```tsx
      <NextUp
        appt={next}
        person={next?.person_id != null ? map.get(next.person_id) : undefined}
        now={now}
      />
```

(d) Add the med banner + notes nudge directly after the `<NextUp .../>` element (before the StatCards `motion.div`):
```tsx
      {data.due_meds.length > 0 && (
        <Card className="flex flex-col gap-2 p-5">
          <h3 className="flex items-center gap-2 font-display text-big font-bold">
            <Pill className="h-6 w-6 text-primary" />
            {slotLabel(data.current_med_slot)} meds
          </h3>
          <ul className="flex flex-col gap-1">
            {data.due_meds.map((m: DueMed, i: number) => (
              <li key={i} className="text-big">
                <span className="font-semibold">{m.name}</span> — {m.dose}
                <span className="text-base text-muted-foreground"> · {m.person_name}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {data.new_notes_count > 0 && (
        <button
          onClick={onOpenNotes}
          className="flex items-center gap-3 rounded-2xl border-2 border-border bg-card p-4 text-left"
        >
          <span className="grid h-12 w-12 shrink-0 place-content-center rounded-2xl bg-primary/15 text-primary">
            <NotebookPen className="h-6 w-6" />
          </span>
          <span className="text-big font-semibold">
            {data.new_notes_count} new note{data.new_notes_count === 1 ? "" : "s"}
          </span>
        </button>
      )}
```

(e) Add a `slotLabel` helper near `greetingFor`:
```tsx
function slotLabel(slot: string): string {
  return { morning: "Morning", noon: "Noon", evening: "Evening", bedtime: "Bedtime" }[slot] ?? "Now";
}
```

(f) Update `NextUp` to accept `now` and render the countdown (amber within 60 min, always with the text). Replace the `NextUp` signature and the block that renders the time:
```tsx
function NextUp({ appt, person, now }: { appt?: Occurrence; person?: Person; now: Date }) {
```
Inside the `appt ?` branch, just below the `formatTime` time `div`, add the countdown line:
```tsx
            {(() => {
              const label = formatCountdown(appt.start, now);
              const soon = new Date(appt.start).getTime() - now.getTime() <= 60 * 60000;
              return (
                <div
                  className={
                    "flex items-center gap-2 text-big font-semibold " +
                    (soon ? "text-highlight" : "text-muted-foreground")
                  }
                >
                  <CalendarClock className="h-5 w-5 shrink-0" /> {label}
                </div>
              );
            })()}
```

- [ ] **Step 4: Run the Today test to verify it passes**

Run: `cd frontend && npm test -- src/screens/Today.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Typecheck + build**

Run: `cd frontend && npx tsc --noEmit && npm run build`
Expected: no type errors; build succeeds.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/screens/Today.tsx frontend/src/screens/Today.test.tsx
git commit -m "feat(reminders): Today countdown, passive med banner, notes nudge"
```

---

## Task 12: Full-suite verification

**Files:** none (verification only).

- [ ] **Step 1: Backend suite**

Run: `cd backend && .venv/Scripts/python -m pytest -q`
Expected: all pass (prior 83 + new notes/today tests), 0 warnings.

- [ ] **Step 2: MCP suite**

Run: `PYTHONPATH=backend backend/.venv/Scripts/python -m pytest mcpserver/tests/ -q`
Expected: all pass (prior 16 + 2 new), 0 warnings.

- [ ] **Step 3: Frontend tests + build**

Run: `cd frontend && npm test -- --run && npm run build`
Expected: all vitest pass (prior 10 + Notes 2 + Today 2 + countdown 4); build clean.

- [ ] **Step 4: Migration smoke against a fresh DB**

Run: `cd backend && DATABASE_URL="sqlite+pysqlite:///./_full.db" .venv/Scripts/python -m alembic upgrade head && rm -f _full.db`
Expected: chains through all migrations to head `a1b2c3d4e5f6`, no errors.

- [ ] **Step 5: Commit any incidental fixes, then report**

```bash
git add -A && git commit -m "test(notes,reminders): full-suite verification green" || echo "nothing to commit"
```

Report the final counts (backend / mcp / frontend) for the deploy step.

---

## Deploy (after the plan is green)

Not a TDD task — run after Task 12 passes. Push the branch, then redeploy to atlas using the established clean-deploy (rebuilds the api image, which runs `alembic upgrade head` on start → creates the `notes` table; preserves `.env`; builds before swapping so a failed build leaves the live app untouched):

```bash
git push origin ui/modernize-2026
git archive --format=tar ui/modernize-2026 | ssh soadmin@100.110.190.10 'rm -rf /tmp/fh-stage && mkdir -p /tmp/fh-stage && tar xf - -C /tmp/fh-stage'
ssh soadmin@100.110.190.10 'set -e; cd /opt/stacks/family-hub; cp -a .env /tmp/fh.env.bak; rm -rf frontend backend mcpserver docs; cp -a /tmp/fh-stage/. ./; test -s .env; docker compose up -d --build; rm -rf /tmp/fh-stage'
```
Then verify: `docker compose ps`, `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8080/`, and check `docker compose logs api --since 2m` shows `Running upgrade 636c8194274e -> a1b2c3d4e5f6` and `Application startup complete`.
