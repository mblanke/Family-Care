from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.clock import local_today
from app.db import get_db
from app.deps import current_user
from app.models.user import User
from app.services import checkin as svc

router = APIRouter(prefix="/api", tags=["checkin"])


@router.post("/checkin")
def check_in(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """"We're doing fine" — any signed-in member can record it; the parents are
    the intended tappers. Idempotent per local day."""
    svc.check_in(db, on=local_today(), user_id=user.id)
    return {"ok": True, "checked_in_today": True}
