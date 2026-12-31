from datetime import date, datetime
from sqlalchemy import ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base

class Appointment(Base):
    __tablename__ = "appointments"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(nullable=False)
    start: Mapped[datetime] = mapped_column(nullable=False, index=True)   # UTC
    end: Mapped[datetime | None] = mapped_column(nullable=True)
    location: Mapped[str | None] = mapped_column(nullable=True)
    person_id: Mapped[int | None] = mapped_column(ForeignKey("people.id"), nullable=True)
    for_both: Mapped[bool] = mapped_column(default=False, nullable=False)
    needs_ride: Mapped[bool] = mapped_column(default=False, nullable=False, index=True)
    notes: Mapped[str | None] = mapped_column(nullable=True)
    recurrence: Mapped[str] = mapped_column(default="none", nullable=False)  # none | monthly
    recur_day: Mapped[int | None] = mapped_column(nullable=True)
    # Who claimed a one-off's ride ("I'll drive"). Null = still needed. Monthly: AppointmentDriver.
    driver_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    canceled: Mapped[bool] = mapped_column(default=False, nullable=False)


class AppointmentSkip(Base):
    """One date of a monthly series that doesn't happen ("cancel just this date"), or that was
    moved out into its own one-off appointment ("change just this date")."""
    __tablename__ = "appointment_skips"
    __table_args__ = (UniqueConstraint("appointment_id", "on_date"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    appointment_id: Mapped[int] = mapped_column(ForeignKey("appointments.id"), nullable=False, index=True)
    on_date: Mapped[date] = mapped_column(nullable=False)


class AppointmentDriver(Base):
    """Who is driving on one date of a monthly series; claiming January says nothing about February."""
    __tablename__ = "appointment_drivers"
    __table_args__ = (UniqueConstraint("appointment_id", "on_date"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    appointment_id: Mapped[int] = mapped_column(ForeignKey("appointments.id"), nullable=False, index=True)
    on_date: Mapped[date] = mapped_column(nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
