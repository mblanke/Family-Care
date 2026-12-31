from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict
from app.schemas._limits import Short, Long


class AppointmentIn(BaseModel):
    title: Short
    start: datetime
    end: datetime | None = None
    location: Short | None = None
    person_id: int | None = None
    for_both: bool = False
    needs_ride: bool = False
    notes: Long | None = None
    recurrence: Literal["none", "monthly"] = "none"
    recur_day: int | None = None


class OccurrenceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)  # /api/week nests service Occurrences
    appointment_id: int
    title: str
    start: datetime
    end: datetime | None
    location: str | None
    person_id: int | None
    for_both: bool
    needs_ride: bool
    notes: str | None
    driver_user_id: int | None = None
    driver_name: str | None = None  # display name of whoever claimed the ride
    recurrence: str = "none"        # none | monthly (the series this occurrence belongs to)
    recur_day: int | None = None
    series_start: datetime | None = None
