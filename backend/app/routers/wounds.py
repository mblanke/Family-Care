from typing import Literal
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from app.db import get_db
from app.deps import check_person_access, current_user, person_for, require_role
from app.models.person import Person
from app.models.user import User
from app.models.wound import Wound, WoundEntry
from app.schemas.wound import (
    EntryIn, EntryOut, PhotoOut, SignOut, WoundDetail, WoundIn, WoundOut, WoundUpdate,
)
from app.services import wound_signs, wound_store, wounds as svc

router = APIRouter(prefix="/api", tags=["wounds"])
_writer = require_role("admin", "family")


def _entry_out(e: WoundEntry) -> EntryOut:
    return EntryOut(
        id=e.id, wound_id=e.wound_id, recorded_at=e.recorded_at, source=e.source,
        length_cm=e.length_cm, width_cm=e.width_cm, depth_cm=e.depth_cm, area_cm2=svc.area_cm2(e),
        tissue=e.tissue, drainage_amount=e.drainage_amount, drainage_colour=e.drainage_colour,
        odour=e.odour, redness=e.redness, redness_cm=e.redness_cm, warmth=e.warmth,
        swelling=e.swelling, maceration=e.maceration, pain=e.pain, temp_c=e.temp_c,
        glucose_mmol=e.glucose_mmol, dressing=e.dressing, offloading_worn=e.offloading_worn,
        signs=list(e.signs or []), clinician_note=e.clinician_note, note=e.note,
        flags=wound_signs.flags_for(e.signs),
        photos=[PhotoOut.model_validate(p) for p in e.photos],
    )


def wound_for(wid: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Wound:
    """A wound the caller may see: 404 if unknown, 403 if a parent asks about someone else."""
    wound = svc.get_wound(db, wid)
    if wound is None:
        raise HTTPException(404, "Wound not found")
    check_person_access(user, wound.person_id)
    return wound


@router.get("/wounds/signs", response_model=list[SignOut])
def list_signs(_: User = Depends(current_user)):
    return wound_signs.catalogue()


@router.get("/people/{pid}/wounds", response_model=list[WoundOut])
def list_wounds(person: Person = Depends(person_for), db: Session = Depends(get_db)):
    return svc.list_wounds(db, person.id)


@router.post("/people/{pid}/wounds", response_model=WoundOut)
def create_wound(
    body: WoundIn,
    person: Person = Depends(person_for),
    db: Session = Depends(get_db),
    user: User = Depends(_writer),
):
    return svc.create_wound(db, person_id=person.id, created_by=user.id, **body.model_dump())


@router.get("/wounds/{wid}", response_model=WoundDetail)
def get_wound(wound: Wound = Depends(wound_for)):
    return WoundDetail(wound=WoundOut.model_validate(wound),
                       entries=[_entry_out(e) for e in wound.entries])


@router.put("/wounds/{wid}", response_model=WoundOut)
def update_wound(
    body: WoundUpdate,
    wound: Wound = Depends(wound_for),
    db: Session = Depends(get_db),
    _: User = Depends(_writer),
):
    return svc.update_wound(db, wound, **body.model_dump())


@router.post("/wounds/{wid}/entries", response_model=EntryOut)
def log_entry(
    body: EntryIn,
    wound: Wound = Depends(wound_for),
    db: Session = Depends(get_db),
    user: User = Depends(_writer),
):
    return _entry_out(svc.log_entry(db, wound, recorded_by=user.id, **body.model_dump()))


@router.post("/wounds/entries/{eid}/photos", response_model=PhotoOut)
def add_photo(
    eid: int,
    kind: Literal["closeup", "context"] = "closeup",
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(_writer),
):
    entry = svc.get_entry(db, eid)
    if entry is None:
        raise HTTPException(404, "Entry not found")
    check_person_access(user, entry.wound.person_id)
    # Read one byte past the cap so an oversized upload is rejected without buffering all of it.
    image = file.file.read(wound_store.MAX_BYTES + 1)
    try:
        return svc.add_photo(db, entry, image, kind=kind)
    except wound_store.StorageFull as exc:
        raise HTTPException(507, str(exc)) from exc
    except wound_store.PhotoRejected as exc:
        too_big = len(image) > wound_store.MAX_BYTES
        raise HTTPException(413 if too_big else 415, str(exc)) from exc
    except svc.TooManyPhotos as exc:
        raise HTTPException(409, str(exc)) from exc


@router.get("/wounds/photos/{photo_id}")
def get_photo(photo_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    photo = svc.get_photo(db, photo_id)
    if photo is None:
        raise HTTPException(404, "Photo not found")
    check_person_access(user, photo.entry.wound.person_id)
    found = wound_store.resolve(photo.path)
    if found is None:
        raise HTTPException(404, "Photo file is missing")
    path, media_type = found
    return FileResponse(path, media_type=media_type, headers={"Cache-Control": "private, max-age=86400"})
