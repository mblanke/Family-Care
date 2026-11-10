from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.clock import local_now
from app.db import get_db
from app.deps import current_user, require_role
from app.models.user import User
from app.schemas.auth import PersonOut
from app.schemas.hospital import ProfileIn, StayIn, StayOut, SummaryOut
from app.services import hospital as svc, people

router = APIRouter(prefix="/api", tags=["hospital"])
_editor = require_role("admin", "family")


def _person_or_404(db: Session, pid: int):
    if people.get_person(db, pid) is None:
        raise HTTPException(404, "Person not found")


@router.get("/people/{pid}/stays", response_model=list[StayOut])
def list_stays(pid: int, db: Session = Depends(get_db), _: User = Depends(current_user)):
    return svc.list_stays(db, pid)


@router.post("/people/{pid}/stays", response_model=StayOut)
def add_stay(pid: int, body: StayIn, db: Session = Depends(get_db), user: User = Depends(_editor)):
    _person_or_404(db, pid)
    try:
        return svc.create_stay(db, person_id=pid, created_by=user.id, **body.model_dump())
    except svc.StayError as e:
        raise HTTPException(422, str(e))


@router.put("/stays/{stay_id}", response_model=StayOut)
def update_stay(stay_id: int, body: StayIn, db: Session = Depends(get_db), _: User = Depends(_editor)):
    try:
        s = svc.update_stay(db, stay_id, **body.model_dump())
    except svc.StayError as e:
        raise HTTPException(422, str(e))
    if s is None:
        raise HTTPException(404, "Stay not found")
    return s


@router.put("/people/{pid}/profile", response_model=PersonOut)
def set_profile(pid: int, body: ProfileIn, db: Session = Depends(get_db), _: User = Depends(_editor)):
    try:
        p = svc.set_profile(db, pid, **body.model_dump())
    except svc.StayError as e:
        raise HTTPException(422, str(e))
    if p is None:
        raise HTTPException(404, "Person not found")
    return p


@router.get("/people/{pid}/summary", response_model=SummaryOut)
def summary(pid: int, db: Session = Depends(get_db), _: User = Depends(current_user)):
    s = svc.summary(db, pid, local_now=local_now())
    if s is None:
        raise HTTPException(404, "Person not found")
    return s
