from datetime import datetime, UTC
from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class Photo(Base):
    """A family photo for the Today rotation. File bytes live on disk under the
    photos data dir (same pattern as med-scan photos); this row is the index."""

    __tablename__ = "photos"

    id: Mapped[int] = mapped_column(primary_key=True)
    filename: Mapped[str] = mapped_column(nullable=False)  # stored name inside the photos dir
    caption: Mapped[str | None] = mapped_column(nullable=True)
    uploaded_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)
