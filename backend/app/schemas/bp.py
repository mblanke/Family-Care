from datetime import datetime
from pydantic import BaseModel, ConfigDict
from app.schemas._limits import Short, Long


class BpIn(BaseModel):
    systolic: int
    diastolic: int
    pulse: int | None = None
    taken_at: datetime | None = None
    note: Long | None = None


class TargetIn(BaseModel):
    sys_low: int
    sys_high: int
    dia_low: int
    dia_high: int
    doctor_label: Short


class TargetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    sys_low: int
    sys_high: int
    dia_low: int
    dia_high: int
    doctor_label: str


class ReadingOut(BaseModel):
    id: int
    systolic: int
    diastolic: int
    pulse: int | None
    taken_at: datetime
    note: str | None
    status: dict | None  # None unless a target is set; factual within/above/below
    recorded_by: int | None = None  # user id; parents may only undo their own


class BpView(BaseModel):
    readings: list[ReadingOut]
    target: TargetOut | None
