from datetime import datetime
from pydantic import BaseModel


class NoteIn(BaseModel):
    body: str
    kind: str = "note"
    staff_name: str | None = None
    occurred_at: datetime | None = None  # local wall-clock; defaults to "now" for a fall


class ResolveIn(BaseModel):
    resolved: bool = True


class NoteOut(BaseModel):
    id: int
    person_id: int
    author_user_id: int
    author_name: str
    body: str
    created_at: datetime
    kind: str = "note"
    staff_name: str | None = None
    occurred_at: datetime | None = None
    resolved_at: datetime | None = None
