from datetime import date
from pydantic import BaseModel, ConfigDict, Field, model_validator
from app.schemas._limits import Short


class BirthdayIn(BaseModel):
    name: Short
    month: int = Field(ge=1, le=12)
    day: int = Field(ge=1, le=31)
    year: int | None = Field(default=None, ge=1900, le=2100)

    @model_validator(mode="after")
    def _real_date(self):
        date(2000, self.month, self.day)  # leap year, so Feb 29 is allowed; Apr 31 raises
        return self


class BirthdayOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    month: int
    day: int
    year: int | None


class UpcomingOut(BaseModel):
    birthday_id: int
    name: str
    next_date: date
    days_until: int
    turning: int | None
