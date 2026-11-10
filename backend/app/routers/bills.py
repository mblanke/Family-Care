from datetime import date, datetime, UTC
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.config import get_settings
from app.db import get_db
from app.deps import current_user, require_role
from app.models.bill import BILL_CADENCES, Bill
from app.schemas.bill import BillIn, BillOut, PaidIn
from app.services import bills as svc

router = APIRouter(prefix="/api/bills", tags=["bills"])
_admin = require_role("admin")


def _local_today() -> date:
    return datetime.now(UTC).astimezone(ZoneInfo(get_settings().app_timezone)).date()


def _decorate(b: Bill, today: date) -> Bill:
    """Attach computed next_due / paid so BillOut (from_attributes) can serialize them."""
    b.next_due = svc.next_due(b, today)
    b.paid = svc.is_paid(b, today)
    return b


def _validate(body: BillIn):
    if body.cadence not in BILL_CADENCES:
        raise HTTPException(422, f"cadence must be one of: {', '.join(BILL_CADENCES)}")
    if body.cadence == "annual" and body.month is None:
        raise HTTPException(422, "annual bills need a month")


@router.get("", response_model=list[BillOut])
def list_(db: Session = Depends(get_db), _=Depends(current_user)):
    today = _local_today()
    return [_decorate(b, today) for b in svc.list_bills(db)]


@router.post("", response_model=BillOut)
def create(body: BillIn, db: Session = Depends(get_db), _=Depends(_admin)):
    _validate(body)
    return _decorate(svc.create(db, **body.model_dump()), _local_today())


@router.put("/{bill_id}", response_model=BillOut)
def update(bill_id: int, body: BillIn, db: Session = Depends(get_db), _=Depends(_admin)):
    _validate(body)
    b = svc.update(db, bill_id, **body.model_dump())
    if b is None:
        raise HTTPException(404, "Bill not found")
    return _decorate(b, _local_today())


@router.post("/{bill_id}/paid", response_model=BillOut)
def set_paid(bill_id: int, body: PaidIn, db: Session = Depends(get_db), _=Depends(_admin)):
    b = svc.set_paid(db, bill_id, body.paid, today=_local_today())
    if b is None:
        raise HTTPException(404, "Bill not found")
    return _decorate(b, _local_today())


@router.delete("/{bill_id}")
def delete(bill_id: int, db: Session = Depends(get_db), _=Depends(_admin)):
    if not svc.delete(db, bill_id):
        raise HTTPException(404, "Bill not found")
    return {"ok": True}
