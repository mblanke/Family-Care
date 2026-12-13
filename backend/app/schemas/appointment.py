from datetime import datetime
from typing import Literal
from pydantic import BaseModel


class AppointmentIn(BaseModel):
    title: str
    start: datetime
    end: datetime | None = None
    location: str | None = None
    person_id: int | None = None
    for_both: bool = False
    needs_ride: bool = False
    notes: str | None = None
    recurrence: Literal["none", "monthly"] = "none"
    recur_day: int | None = None


class OccurrenceOut(BaseModel):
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
