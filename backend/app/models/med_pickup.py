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
