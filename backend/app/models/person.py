from datetime import date
from sqlalchemy import Text
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base


class Person(Base):
    __tablename__ = "people"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(nullable=False)
    slug: Mapped[str] = mapped_column(unique=True, nullable=False, index=True)
    color: Mapped[str] = mapped_column(nullable=False)  # hex, e.g. "#1f6feb"
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    sort_order: Mapped[int] = mapped_column(default=0, nullable=False)
    # Profile shown on the summary for care staff. Free text, recorded verbatim, never interpreted.
    date_of_birth: Mapped[date | None] = mapped_column(nullable=True)
    allergies: Mapped[str | None] = mapped_column(Text, nullable=True)
    conditions: Mapped[str | None] = mapped_column(Text, nullable=True)
    mobility_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
