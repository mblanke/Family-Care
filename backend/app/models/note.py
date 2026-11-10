from datetime import datetime, UTC
from sqlalchemy import ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base

MAX_NOTE_LEN = 2000
# The care log reuses the notes table. "note" is the original free-form board note;
# the others are logged while working with hospital / care staff.
NOTE_KINDS = ("note", "update", "question", "fall", "discharge")
# Kinds that can be checked off (a question answered, a discharge item done).
RESOLVABLE_KINDS = ("question", "discharge")
MAX_STAFF_NAME_LEN = 120


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class Note(Base):
    __tablename__ = "notes"
    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id"), nullable=False, index=True)
    author_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)
    kind: Mapped[str] = mapped_column(default="note", server_default="note", nullable=False, index=True)
    staff_name: Mapped[str | None] = mapped_column(nullable=True)  # who said it (nurse, doctor)
    occurred_at: Mapped[datetime | None] = mapped_column(nullable=True)  # local wall-clock, when it happened
    resolved_at: Mapped[datetime | None] = mapped_column(nullable=True)  # naive UTC, like created_at
