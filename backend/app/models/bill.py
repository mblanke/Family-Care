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
