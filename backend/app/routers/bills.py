from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db import get_db
from app.deps import current_user, require_role
from app.models.bill import BILL_CADENCES
from app.schemas.bill import BillIn, BillOut
from app.services import bills as svc

router = APIRouter(prefix="/api/bills", tags=["bills"])
_admin = require_role("admin")


def _validate(body: BillIn):
    if body.cadence not in BILL_CADENCES:
        raise HTTPException(422, f"cadence must be one of: {', '.join(BILL_CADENCES)}")
    if body.cadence == "annual" and body.month is None:
        raise HTTPException(422, "annual bills need a month")


@router.get("", response_model=list[BillOut])
def list_(db: Session = Depends(get_db), _=Depends(current_user)):
    return svc.list_bills(db)


@router.post("", response_model=BillOut)
def create(body: BillIn, db: Session = Depends(get_db), _=Depends(_admin)):
    _validate(body)
    return svc.create(db, **body.model_dump())


@router.put("/{bill_id}", response_model=BillOut)
def update(bill_id: int, body: BillIn, db: Session = Depends(get_db), _=Depends(_admin)):
    _validate(body)
    b = svc.update(db, bill_id, **body.model_dump())
    if b is None:
        raise HTTPException(404, "Bill not found")
    return b


@router.delete("/{bill_id}")
def delete(bill_id: int, db: Session = Depends(get_db), _=Depends(_admin)):
    if not svc.delete(db, bill_id):
        raise HTTPException(404, "Bill not found")
    return {"ok": True}
