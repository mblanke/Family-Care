from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db import get_db
from app.deps import current_user, require_role
from app.models.med_pickup import PICKUP_CADENCES
from app.schemas.med_pickup import PickupIn, PickupOut
from app.services import med_pickups as svc, people

router = APIRouter(prefix="/api", tags=["med_pickups"])
_admin = require_role("admin")


@router.get("/med-pickups", response_model=list[PickupOut])
def list_(db: Session = Depends(get_db), _=Depends(current_user)):
    return svc.list_all(db)


@router.put("/people/{pid}/med-pickup", response_model=PickupOut)
def set_(pid: int, body: PickupIn, db: Session = Depends(get_db), _=Depends(_admin)):
    if people.get_person(db, pid) is None:
        raise HTTPException(404, "Person not found")
    if body.cadence not in PICKUP_CADENCES:
        raise HTTPException(422, f"cadence must be one of: {', '.join(PICKUP_CADENCES)}")
    return svc.upsert(db, person_id=pid, cadence=body.cadence, next_pickup=body.next_pickup)


@router.post("/people/{pid}/med-pickup/done", response_model=PickupOut)
def done(pid: int, db: Session = Depends(get_db), _=Depends(_admin)):
    row = svc.mark_picked_up(db, pid)
    if row is None:
        raise HTTPException(404, "No pickup schedule for this person")
    return row
