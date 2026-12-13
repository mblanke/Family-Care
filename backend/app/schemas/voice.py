from pydantic import BaseModel, Field


class InterpretIn(BaseModel):
    transcript: str = Field(min_length=1, max_length=500)


class IntentOut(BaseModel):
    action: str
    params: dict = {}
    confidence: float = 0.0
    needs_confirmation: bool = False
    speak: str = ""


class ExecuteIn(BaseModel):
    action: str
    params: dict = {}


class ExecuteOut(BaseModel):
    ok: bool
    speak: str
