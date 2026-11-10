from datetime import datetime, date
from pydantic import BaseModel, ConfigDict, field_validator
from app.models.medication import parse_times


class MedIn(BaseModel):
    name: str
    dose: str
    slot: str = "morning"
    times: dict[str, float] | None = None  # optional full schedule {slot: qty}; falls back to {slot: 1}
    purpose: str | None = None
    prescriber: str | None = None
    prn: bool = False
    reason: str | None = None
    scan_id: str | None = None
    keep_photo: bool = False


class DoseIn(BaseModel):
    new_dose: str
    reason: str | None = None


class StopIn(BaseModel):
    reason: str | None = None


class NoteIn(BaseModel):
    summary: str


class TimesIn(BaseModel):
    # slot key -> quantity (e.g. {"morning": 0.5, "bedtime": 1})
    times: dict[str, float]


class MedOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    dose: str
    slot: str
    times: dict[str, float]
    purpose: str | None
    prescriber: str | None
    prn: bool
    active: bool
    pack_pickup: date | None

    @field_validator("times", mode="before")
    @classmethod
    def _parse(cls, v):
        # The ORM stores the schedule as a string in `slots`; expose {slot: qty}.
        if isinstance(v, str):
            return parse_times(v)
        return v


class ChangeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    change_type: str
    summary: str
    reason: str | None
    recorded_at: datetime
    medication_id: int | None


class RegimenOut(BaseModel):
    regimen: list[MedOut]
    history: list[ChangeOut]
