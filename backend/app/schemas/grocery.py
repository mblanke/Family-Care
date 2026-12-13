from pydantic import BaseModel, ConfigDict
from app.schemas._limits import Short, Long


class GroceryIn(BaseModel):
    name: Short
    store: Short = "either"
    qty: int = 1


class GroceryCheckIn(BaseModel):
    checked: bool


class GroceryQtyIn(BaseModel):
    qty: int


class GroceryNameIn(BaseModel):
    name: Short


class GroceryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    store: str
    qty: int
    checked: bool
