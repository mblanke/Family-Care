from datetime import date
from pydantic import BaseModel
from app.schemas.appointment import OccurrenceOut
from app.schemas.todo import TodoOut
from app.schemas.birthday import UpcomingOut


class BillDueOut(BaseModel):
    id: int
    name: str
    holder: str | None
    next_due: date
    day_label: str


class PickupDueOut(BaseModel):
    person_id: int
    person_name: str
    next_pickup: date


class TodayOut(BaseModel):
    appointments: list[OccurrenceOut]
    rides_today: list[OccurrenceOut]
    open_todos: list[TodoOut]
    upcoming_birthdays: list[UpcomingOut]
    new_notes_count: int
    bills_due: list[BillDueOut]
    med_pickups_due: list[PickupDueOut]
    checked_in_today: bool = False


class DayOut(BaseModel):
    date: date
    appointments: list[OccurrenceOut]


class WeekOut(BaseModel):
    week_start: date
    days: list[DayOut]
    driver_runs: list[OccurrenceOut]
