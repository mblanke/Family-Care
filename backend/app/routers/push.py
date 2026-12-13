from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from app.config import get_settings
from app.db import get_db
from app.deps import current_user
from app.models.user import User
from app.schemas.push import SubscribeIn, UnsubscribeIn, VapidKeyOut, PushResultOut
from app.services import push as svc

router = APIRouter(prefix="/api/push", tags=["push"])


@router.get("/vapid-public-key", response_model=VapidKeyOut)
def vapid_public_key(_: User = Depends(current_user)):
    """The browser needs this to subscribe. Empty when push isn't configured — the UI then
    hides the 'enable notifications' button and relies on the on-screen feed."""
    return VapidKeyOut(public_key=get_settings().vapid_public_key)


@router.post("/subscribe", status_code=204)
def subscribe(
    body: SubscribeIn,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    try:
        svc.register(
            db,
            user_id=user.id,
            endpoint=body.endpoint,
            p256dh=body.keys.p256dh,
            auth=body.keys.auth,
            user_agent=request.headers.get("user-agent"),
        )
    except svc.InvalidEndpoint as e:
        raise HTTPException(422, str(e))
    except svc.EndpointTaken as e:
        raise HTTPException(409, str(e))


@router.post("/unsubscribe", status_code=204)
def unsubscribe(body: UnsubscribeIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    # Always 204, so the reply doesn't tell whether someone else's endpoint exists.
    svc.unregister(db, user_id=user.id, endpoint=body.endpoint)


@router.post("/test", response_model=PushResultOut)
def test(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Send a test notification to the current user's own devices, so a parent (or the
    caregiver) can confirm notifications actually arrive after granting permission."""
    if not get_settings().push_enabled:
        raise HTTPException(503, "Push is not configured on the server.")
    payload = {
        "title": "Family Hub",
        "body": "Notifications are working. You'll be reminded here.",
        "url": "/",
        "tag": "test",
    }
    sent = 0
    for sub in svc.subscriptions_for(db):
        if sub.user_id == user.id and svc.send_web_push(db, sub, payload):
            sent += 1
    return PushResultOut(sent=sent)
