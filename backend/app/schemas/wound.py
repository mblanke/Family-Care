from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator
from app.services.wound_signs import SIGN_KEYS
from app.schemas._limits import Short, Long

Laterality = Literal["left", "right", "na"]
Tissue = Literal["closed", "epithelial", "granulation", "slough", "necrotic"]
DrainageAmount = Literal["none", "light", "moderate", "heavy"]
DrainageColour = Literal["clear", "bloody", "yellow_green", "other"]


class WoundIn(BaseModel):
    site: str = Field(min_length=1, max_length=200)
    laterality: Laterality = "na"
    first_noticed: date | None = None
    cause: Long | None = None
    care_plan: Long | None = None

    @field_validator("site")
    @classmethod
    def _site_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("site is required")
        return v.strip()


class WoundUpdate(WoundIn):
    status: Literal["open", "healed"] | None = None   # omitted = leave the status as it is


class WoundOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    person_id: int
    site: str
    laterality: str
    first_noticed: date | None
    cause: str | None
    care_plan: str | None
    status: str
    healed_at: datetime | None
    created_at: datetime


class EntryIn(BaseModel):
    recorded_at: datetime | None = None
    source: Literal["caregiver", "clinic"] = "caregiver"
    length_cm: float | None = Field(default=None, ge=0, le=50)
    width_cm: float | None = Field(default=None, ge=0, le=50)
    depth_cm: float | None = Field(default=None, ge=0, le=20)
    tissue: Tissue | None = None
    drainage_amount: DrainageAmount | None = None
    drainage_colour: DrainageColour | None = None
    odour: bool | None = None
    redness: bool | None = None
    redness_cm: float | None = Field(default=None, ge=0, le=50)
    warmth: bool | None = None
    swelling: bool | None = None
    maceration: bool | None = None
    pain: int | None = Field(default=None, ge=0, le=10)
    temp_c: float | None = Field(default=None, ge=30, le=45)
    glucose_mmol: float | None = Field(default=None, ge=0, le=60)
    dressing: Long | None = None
    offloading_worn: bool | None = None
    signs: list[str] = Field(default_factory=list)
    clinician_note: Long | None = None
    note: Long | None = None

    @field_validator("signs")
    @classmethod
    def _known_signs(cls, v: list[str]) -> list[str]:
        unknown = [s for s in v if s not in SIGN_KEYS]
        if unknown:
            raise ValueError(f"unknown warning sign: {', '.join(unknown)}")
        return list(dict.fromkeys(v))  # de-duplicate, keep order


class PhotoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    kind: str


class FlagsOut(BaseModel):
    level: Literal["none", "same_day", "emergency"]
    message: str | None
    reasons: list[str]


class EntryOut(BaseModel):
    id: int
    wound_id: int
    recorded_at: datetime
    source: str
    length_cm: float | None
    width_cm: float | None
    depth_cm: float | None
    area_cm2: float | None
    tissue: str | None
    drainage_amount: str | None
    drainage_colour: str | None
    odour: bool | None
    redness: bool | None
    redness_cm: float | None
    warmth: bool | None
    swelling: bool | None
    maceration: bool | None
    pain: int | None
    temp_c: float | None
    glucose_mmol: float | None
    dressing: str | None
    offloading_worn: bool | None
    signs: list[str]
    clinician_note: str | None
    note: str | None
    flags: FlagsOut
    photos: list[PhotoOut]


class WoundDetail(BaseModel):
    wound: WoundOut
    entries: list[EntryOut]


class SignOut(BaseModel):
    key: str
    label: str
    level: Literal["same_day", "emergency"]
