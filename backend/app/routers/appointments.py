from datetime import date, datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.db import get_db
from app.deps import current_user, require_role
from app.models.user import User
from app.schemas.appointment import AppointmentIn, OccurrenceOut
from app.services import appointments as svc

router = APIRouter(prefix="/api/appointments", tags=["appointments"])
_editor = require_role("admin", "family")


class RideClaimIn(BaseModel):
    claim: bool  # true = "I'll drive" (caller becomes driver), false = release
    on: date | None = None  # which date; required for a monthly appointment


@router.get("", response_model=list[OccurrenceOut])
def list_appointments(start: datetime = Query(...), end: datetime = Query(...),
                      db: Session = Depends(get_db), _=Depends(current_user)):
    if start.tzinfo is not None or end.tzinfo is not None:
        start, end = start.replace(tzinfo=None), end.replace(tzinfo=None)  # clients send local wall time
    if end < start or (end - start).days > 400:
        raise HTTPException(422, "The date range must run forward and span at most 400 days.")
    return svc.list_between(db, start, end)


@router.post("", response_model=OccurrenceOut)
def create(body: AppointmentIn, db: Session = Depends(get_db), user: User = Depends(_editor)):
    a = svc.create(db, created_by=user.id, **body.model_dump())
    return svc.expand_occurrences(a, a.start, a.start)[0]


@router.put("/{appt_id}")
def update(appt_id: int, body: AppointmentIn, db: Session = Depends(get_db), _: User = Depends(_editor)):
    if svc.update(db, appt_id, **body.model_dump()) is None:
        raise HTTPException(404, "Appointment not found")
    return {"ok": True}


@router.post("/{appt_id}/cancel")
def cancel(appt_id: int, db: Session = Depends(get_db), _: User = Depends(_editor)):
    if not svc.cancel(db, appt_id):
        raise HTTPException(404, "Appointment not found")
    return {"ok": True}


@router.post("/{appt_id}/occurrences/{on}/cancel")
def cancel_occurrence(appt_id: int, on: date, db: Session = Depends(get_db), _: User = Depends(_editor)):
    """Cancel just this date of a monthly appointment."""
    try:
        svc.skip_occurrence(db, appt_id, on)
    except svc.NotAnOccurrence as e:
        raise HTTPException(404, str(e))
    return {"ok": True}


@router.put("/{appt_id}/occurrences/{on}", response_model=OccurrenceOut)
def edit_occurrence(appt_id: int, on: date, body: AppointmentIn,
                    db: Session = Depends(get_db), user: User = Depends(_editor)):
    """Change just this date of a monthly appointment; it becomes its own one-off."""
    try:
        one = svc.edit_occurrence(db, appt_id, on, created_by=user.id, **body.model_dump())
    except svc.NotAnOccurrence as e:
        raise HTTPException(404, str(e))
    return svc.expand_occurrences(one, one.start, one.start)[0]


@router.post("/{appt_id}/ride-claim")
def ride_claim(appt_id: int, body: RideClaimIn,
               db: Session = Depends(get_db), user: User = Depends(_editor)):
    """Claim or release a ride. The parents then see "Ann is driving"."""
    driver = user.id if body.claim else None
    try:
        found = svc.set_driver(db, appt_id, driver_user_id=driver, on=body.on)
    except svc.DateRequired as e:
        raise HTTPException(422, str(e))
    except svc.NotAnOccurrence as e:
        raise HTTPException(404, str(e))
    if not found:
        raise HTTPException(404, "Appointment not found")
    return {"ok": True, "driver_user_id": driver}
