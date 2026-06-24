from datetime import datetime
from pydantic import BaseModel


class NoteIn(BaseModel):
    body: str


class NoteOut(BaseModel):
    id: int
    person_id: int
    author_user_id: int
    author_name: str
    body: str
    created_at: datetime
