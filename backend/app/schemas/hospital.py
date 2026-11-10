from datetime import date, datetime
from pydantic import BaseModel, ConfigDict
from app.schemas.auth import PersonOut
from app.schemas.bp import ReadingOut, TargetOut
from app.schemas.contact import ContactOut
from app.schemas.medication import ChangeOut, MedOut
from app.schemas.note import NoteOut


class StayIn(BaseModel):
    hospital: str
    ward: str | None = None
    room: str | None = None
    ward_phone: str | None = None
    reason: str | None = None
    admitted_on: date
    discharged_on: date | None = None


class StayOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    person_id: int
    hospital: str
    ward: str | None
    room: str | None
    ward_phone: str | None
    reason: str | None
    admitted_on: date
    discharged_on: date | None


class ProfileIn(BaseModel):
    date_of_birth: date | None = None
    allergies: str | None = None
    conditions: str | None = None
    mobility_notes: str | None = None


class SummaryOut(BaseModel):
    """Everything a caregiver shows hospital staff about one person. Facts only."""
    generated_at: datetime  # family-local wall clock
    person: PersonOut
    current_stay: StayOut | None
    medications: list[MedOut]            # active only
    medication_changes: list[ChangeOut]  # last 30 days, newest first
    bp_readings: list[ReadingOut]        # last 5, newest first
    bp_target: TargetOut | None
    falls: list[NoteOut]                 # last 90 days, newest first
    open_questions: list[NoteOut]
    contacts: list[ContactOut]           # emergency + linked to this person
