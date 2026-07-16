import os
import uuid

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user, require_role
from app.models.photo import Photo
from app.models.user import User

router = APIRouter(prefix="/api/photos", tags=["photos"])
_editor = require_role("admin", "family")

# Same volume root as med photos (/data), its own folder.
PHOTO_DIR = os.environ.get("FAMILY_PHOTO_DIR", "/data/family-photos")
ALLOWED = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MAX_BYTES = 10 * 1024 * 1024


def _row(p: Photo) -> dict:
    return {"id": p.id, "caption": p.caption, "created_at": p.created_at.isoformat()}


@router.get("")
def list_photos(db: Session = Depends(get_db), _: User = Depends(current_user)):
    rows = db.scalars(select(Photo).order_by(Photo.id)).all()
    return [_row(p) for p in rows]


@router.post("")
async def upload(file: UploadFile = File(...), caption: str | None = Form(None),
                 db: Session = Depends(get_db), user: User = Depends(_editor)):
    ext = ALLOWED.get(file.content_type or "")
    if ext is None:
        raise HTTPException(422, "Use a JPEG, PNG, or WebP image.")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(422, "Image is too large (10 MB max).")
    os.makedirs(PHOTO_DIR, exist_ok=True)
    name = f"{uuid.uuid4().hex}{ext}"
    with open(os.path.join(PHOTO_DIR, name), "wb") as f:
        f.write(data)
    p = Photo(filename=name, caption=(caption or "").strip() or None, uploaded_by=user.id)
    db.add(p)
    db.commit(); db.refresh(p)
    return _row(p)


@router.get("/{photo_id}/file")
def file_(photo_id: int, db: Session = Depends(get_db), _: User = Depends(current_user)):
    p = db.get(Photo, photo_id)
    if p is None:
        raise HTTPException(404, "Photo not found")
    path = os.path.join(PHOTO_DIR, p.filename)
    if not os.path.isfile(path):
        raise HTTPException(404, "Photo file missing")
    return FileResponse(path)


@router.delete("/{photo_id}", status_code=204)
def delete(photo_id: int, db: Session = Depends(get_db), _: User = Depends(_editor)):
    p = db.get(Photo, photo_id)
    if p is None:
        raise HTTPException(404, "Photo not found")
    path = os.path.join(PHOTO_DIR, p.filename)
    db.delete(p)
    db.commit()
    if os.path.isfile(path):
        os.remove(path)
