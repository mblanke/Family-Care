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
    user = db.get(User, author_id)
    author_name = user.display_name if user else "Unknown"
    return _to_dict(n, author_name)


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
