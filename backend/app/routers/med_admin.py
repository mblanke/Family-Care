from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.clock import local_today
from app.db import get_db
from app.deps import current_user, require_role
from app.models.user import User
from app.schemas.med_admin import MarkIn, DayAdminOut, AdherenceOut
from app.services import med_admin as svc, people

router = APIRouter(prefix="/api", tags=["med_admin"])
# Marking your own pills taken is benign and the parents need to do it themselves,
# so any signed-in role may record — same stance as logging a BP reading.
_marker = require_role("admin", "family", "parent")


@router.get("/people/{pid}/med-admin", response_model=DayAdminOut)
def day(
    pid: int,
    on: date | None = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(current_user),
):
    if people.get_person(db, pid) is None:
        raise HTTPException(404, "Person not found")
    d = on or local_today()
    return DayAdminOut(on=d, slots=svc.slot_status(db, person_id=pid, on=d))


@router.get("/people/{pid}/med-adherence", response_model=AdherenceOut)
def adherence(
    pid: int,
    days: int = Query(7, ge=1, le=90),
    db: Session = Depends(get_db),
    _: User = Depends(current_user),
):
    """Per-day taken/due counts ending today — feeds the positive-framing streak strip."""
    if people.get_person(db, pid) is None:
        raise HTTPException(404, "Person not found")
    return AdherenceOut(days=svc.adherence_summary(db, person_id=pid, end=local_today(), days=days))


@router.post("/people/{pid}/med-admin", response_model=DayAdminOut)
def mark(
    pid: int,
    body: MarkIn,
    db: Session = Depends(get_db),
    user: User = Depends(_marker),
):
    if people.get_person(db, pid) is None:
        raise HTTPException(404, "Person not found")
    d = body.on or local_today()
    try:
        svc.mark_slot_taken(db, person_id=pid, slot=body.slot, on=d, recorded_by=user.id)
    except ValueError as e:
        raise HTTPException(422, str(e))
    return DayAdminOut(on=d, slots=svc.slot_status(db, person_id=pid, on=d))


@router.delete("/people/{pid}/med-admin/{slot}", response_model=DayAdminOut)
def unmark(
    pid: int,
    slot: str,
    on: date | None = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(_marker),
):
    if people.get_person(db, pid) is None:
        raise HTTPException(404, "Person not found")
    d = on or local_today()
    svc.unmark_slot(db, person_id=pid, slot=slot, on=d)
    return DayAdminOut(on=d, slots=svc.slot_status(db, person_id=pid, on=d))
