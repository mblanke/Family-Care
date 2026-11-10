from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.db import get_db
from app.deps import current_user
from app.models.user import User
from app.schemas.note import NoteIn, NoteOut, ResolveIn
from app.services import notes as svc, people

router = APIRouter(prefix="/api", tags=["notes"])


@router.get("/people/{pid}/notes", response_model=list[NoteOut])
def list_notes(
    pid: int,
    kind: str | None = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(current_user),
):
    try:
        return svc.list_for_person(db, pid, kind=kind)
    except svc.NoteError as e:
        raise HTTPException(status_code=422, detail=str(e))


@router.post("/people/{pid}/notes", response_model=NoteOut)
def add_note(pid: int, body: NoteIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if people.get_person(db, pid) is None:
        raise HTTPException(404, "Person not found")
    try:
        return svc.create(db, person_id=pid, author_id=user.id, body=body.body, kind=body.kind,
                          staff_name=body.staff_name, occurred_at=body.occurred_at)
    except svc.NoteError as e:
        raise HTTPException(status_code=422, detail=str(e))


@router.post("/notes/{note_id}/resolve", response_model=NoteOut)
def resolve_note(note_id: int, body: ResolveIn, db: Session = Depends(get_db), _: User = Depends(current_user)):
    """Check off (or re-open) a question for staff or a discharge item."""
    r = svc.set_resolved(db, note_id=note_id, resolved=body.resolved)
    if r == "not_found":
        raise HTTPException(status_code=404, detail="Note not found")
    if r == "not_resolvable":
        raise HTTPException(status_code=422, detail="Only questions and discharge items can be checked off")
    return r


@router.delete("/notes/{note_id}")
def delete_note(note_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    r = svc.delete(db, note_id=note_id, requester_id=user.id, requester_role=user.role)
    if r == "not_found":
        raise HTTPException(status_code=404, detail="Note not found")
    if r == "forbidden":
        raise HTTPException(status_code=403, detail="You can only delete your own notes")
    return {"ok": True}
