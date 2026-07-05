from datetime import date
from pydantic import BaseModel


class MarkIn(BaseModel):
    slot: str
    on: date | None = None  # defaults to the family-local "today" server-side


class SlotStatus(BaseModel):
    slot: str
    due: bool
    taken: bool


class DayAdminOut(BaseModel):
    on: date
    slots: list[SlotStatus]


class AdherenceDay(BaseModel):
    on: date
    due: int
    taken: int


class AdherenceOut(BaseModel):
    days: list[AdherenceDay]  # oldest first, ending today
