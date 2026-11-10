from datetime import date
from pydantic import BaseModel, ConfigDict


class BillIn(BaseModel):
    name: str
    cadence: str = "monthly"
    due_day_start: int
    holder: str | None = None
    month: int | None = None
    due_day_end: int | None = None
    active: bool = True


class BillOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    holder: str | None
    cadence: str
    month: int | None
    due_day_start: int
    due_day_end: int | None
    active: bool
    next_due: date
    paid: bool


class PaidIn(BaseModel):
    paid: bool
