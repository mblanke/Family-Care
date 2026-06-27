from pydantic import BaseModel


class PushKeys(BaseModel):
    p256dh: str
    auth: str


class SubscribeIn(BaseModel):
    # Matches the browser's PushSubscription.toJSON() shape.
    endpoint: str
    keys: PushKeys


class UnsubscribeIn(BaseModel):
    endpoint: str


class VapidKeyOut(BaseModel):
    public_key: str


class PushResultOut(BaseModel):
    sent: int
