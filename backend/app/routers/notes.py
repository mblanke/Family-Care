from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db import get_db
from app.deps import current_user
from app.models.user import User
from app.schemas.note import NoteIn, NoteOut
from app.services import notes as svc, people

router = APIRouter(prefix="/api", tags=["notes"])


@router.get("/people/{pid}/notes", response_model=list[NoteOut])
def list_notes(pid: int, db: Session = Depends(get_db), _: User = Depends(current_user)):
    return svc.list_for_person(db, pid)


@router.post("/people/{pid}/notes", response_model=NoteOut)
def add_note(pid: int, body: NoteIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if people.get_person(db, pid) is None:
        raise HTTPException(404, "Person not found")
    try:
        return svc.create(db, person_id=pid, author_id=user.id, body=body.body)
    except svc.NoteError as e:
        raise HTTPException(status_code=422, detail=str(e))


@router.delete("/notes/{note_id}")
def delete_note(note_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    r = svc.delete(db, note_id=note_id, requester_id=user.id, requester_role=user.role)
    if r == "not_found":
        raise HTTPException(status_code=404, detail="Note not found")
    if r == "forbidden":
        raise HTTPException(status_code=403, detail="You can only delete your own notes")
    return {"ok": True}
