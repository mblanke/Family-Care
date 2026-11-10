from datetime import datetime, UTC
from zoneinfo import ZoneInfo
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from app.models.note import (
    Note, MAX_NOTE_LEN, MAX_STAFF_NAME_LEN, NOTE_KINDS, RESOLVABLE_KINDS,
)
from app.models.user import User
from app.config import get_settings


class NoteError(ValueError):
    """Raised when a note fails validation."""


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _clean_body(body: str) -> str:
    b = (body or "").strip()
    if not b:
        raise NoteError("Note cannot be empty.")
    if len(b) > MAX_NOTE_LEN:
        raise NoteError(f"Note is too long (max {MAX_NOTE_LEN} characters).")
    return b


def _clean_kind(kind: str | None) -> str:
    k = (kind or "note").strip().lower()
    if k not in NOTE_KINDS:
        raise NoteError(f"kind must be one of: {', '.join(NOTE_KINDS)}")
    return k


def _clean_staff(name: str | None) -> str | None:
    s = (name or "").strip()
    if not s:
        return None
    if len(s) > MAX_STAFF_NAME_LEN:
        raise NoteError(f"Staff name is too long (max {MAX_STAFF_NAME_LEN} characters).")
    return s


def _local_naive(dt: datetime | None) -> datetime | None:
    """`occurred_at` is stored as family-local wall clock. A naive value is taken as already
    local; an aware one (e.g. "…Z") is converted, not just stripped."""
    if dt is None or dt.tzinfo is None:
        return dt
    return dt.astimezone(ZoneInfo(get_settings().app_timezone)).replace(tzinfo=None)


def _to_dict(n: Note, author_name: str) -> dict:
    return {"id": n.id, "person_id": n.person_id, "author_user_id": n.author_user_id,
            "author_name": author_name, "body": n.body, "created_at": n.created_at,
            "kind": n.kind, "staff_name": n.staff_name, "occurred_at": n.occurred_at,
            "resolved_at": n.resolved_at}


def _query(person_id: int | None = None):
    stmt = select(Note, User.display_name).join(User, User.id == Note.author_user_id)
    if person_id is not None:
        stmt = stmt.where(Note.person_id == person_id)
    return stmt


def list_for_person(db: Session, person_id: int, *, kind: str | None = None) -> list[dict]:
    stmt = _query(person_id)
    if kind is not None:
        stmt = stmt.where(Note.kind == _clean_kind(kind))
    rows = db.execute(stmt.order_by(Note.created_at.desc(), Note.id.desc())).all()
    return [_to_dict(n, name) for n, name in rows]


def create(
    db: Session, *, person_id: int, author_id: int, body: str,
    kind: str = "note", staff_name: str | None = None, occurred_at: datetime | None = None,
) -> dict:
    n = Note(person_id=person_id, author_user_id=author_id, body=_clean_body(body),
             kind=_clean_kind(kind), staff_name=_clean_staff(staff_name),
             occurred_at=_local_naive(occurred_at))
    db.add(n); db.commit(); db.refresh(n)
    user = db.get(User, author_id)
    author_name = user.display_name if user else "Unknown"
    return _to_dict(n, author_name)


def set_resolved(db: Session, *, note_id: int, resolved: bool) -> dict | str:
    """Check off (or re-open) a question / discharge item. Returns the note dict,
    or "not_found" / "not_resolvable"."""
    n = db.get(Note, note_id)
    if n is None:
        return "not_found"
    if n.kind not in RESOLVABLE_KINDS:
        return "not_resolvable"
    n.resolved_at = _now() if resolved else None
    db.commit(); db.refresh(n)
    user = db.get(User, n.author_user_id)
    return _to_dict(n, user.display_name if user else "Unknown")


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


def open_items(db: Session, person_id: int, *, kind: str) -> list[dict]:
    """Unresolved questions / discharge items for a person, oldest first (ask in order)."""
    rows = db.execute(
        _query(person_id).where(Note.kind == _clean_kind(kind), Note.resolved_at.is_(None))
        .order_by(Note.created_at, Note.id)
    ).all()
    return [_to_dict(n, name) for n, name in rows]


def falls_since(db: Session, person_id: int, *, since: datetime) -> list[dict]:
    """Falls logged for a person since `since` (naive UTC, compared to created_at), newest first."""
    rows = db.execute(
        _query(person_id).where(Note.kind == "fall", Note.created_at >= since)
        .order_by(Note.created_at.desc(), Note.id.desc())
    ).all()
    return [_to_dict(n, name) for n, name in rows]
