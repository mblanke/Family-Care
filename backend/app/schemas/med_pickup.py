from datetime import date
from pydantic import BaseModel, ConfigDict

class PickupIn(BaseModel):
    cadence: str
    next_pickup: date

class PickupOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    person_id: int
    cadence: str
    next_pickup: date
    active: bool
