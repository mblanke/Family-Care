from pydantic import BaseModel


class NudgeOut(BaseModel):
    key: str
    kind: str
    title: str
    body: str
    priority: int
    person_id: int | None = None
    deep_link: str | None = None


class CareFeedOut(BaseModel):
    nudges: list[NudgeOut]
