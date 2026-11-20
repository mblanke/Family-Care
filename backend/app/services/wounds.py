from datetime import date, datetime, UTC
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.wound import Wound, WoundEntry, WoundPhoto
from app.services import wound_store


def _clean(text: str | None) -> str | None:
    text = (text or "").strip()
    return text or None


def create_wound(
    db: Session,
    *,
    person_id: int,
    site: str,
    created_by: int,
    laterality: str = "na",
    first_noticed: date | None = None,
    cause: str | None = None,
    care_plan: str | None = None,
) -> Wound:
    w = Wound(person_id=person_id, site=site.strip(), laterality=laterality,
              first_noticed=first_noticed, cause=_clean(cause), care_plan=_clean(care_plan),
              created_by=created_by)
    db.add(w)
    db.commit()
    db.refresh(w)
    return w


def update_wound(
    db: Session,
    wound: Wound,
    *,
    site: str,
    laterality: str,
    first_noticed: date | None,
    cause: str | None,
    care_plan: str | None,
    status: str | None = None,
) -> Wound:
    wound.site = site.strip()
    wound.laterality = laterality
    wound.first_noticed = first_noticed
    wound.cause = _clean(cause)
    wound.care_plan = _clean(care_plan)
    if status == "healed" and wound.status != "healed":
        wound.healed_at = datetime.now(UTC).replace(tzinfo=None)
    elif status == "open":
        wound.healed_at = None
    if status is not None:
        wound.status = status
    db.commit()
    db.refresh(wound)
    return wound


def list_wounds(db: Session, person_id: int) -> list[Wound]:
    """Open wounds first, then newest."""
    stmt = select(Wound).where(Wound.person_id == person_id).order_by(
        Wound.status.desc(), Wound.created_at.desc(), Wound.id.desc()
    )
    return list(db.scalars(stmt))


def get_wound(db: Session, wound_id: int) -> Wound | None:
    return db.get(Wound, wound_id)


def get_entry(db: Session, entry_id: int) -> WoundEntry | None:
    return db.get(WoundEntry, entry_id)


def get_photo(db: Session, photo_id: int) -> WoundPhoto | None:
    return db.get(WoundPhoto, photo_id)


def log_entry(db: Session, wound: Wound, *, recorded_by: int,
              recorded_at: datetime | None = None, **fields) -> WoundEntry:
    for key in ("dressing", "clinician_note", "note"):
        fields[key] = _clean(fields.get(key))
    e = WoundEntry(wound_id=wound.id, recorded_by=recorded_by,
                   **({"recorded_at": recorded_at} if recorded_at else {}), **fields)
    db.add(e)
    db.commit()
    db.refresh(e)
    return e


def area_cm2(entry: WoundEntry) -> float | None:
    """Length x width, the surface-area figure clinicians trend. None unless both were measured."""
    if entry.length_cm is None or entry.width_cm is None:
        return None
    return round(entry.length_cm * entry.width_cm, 2)


class TooManyPhotos(ValueError):
    pass


def add_photo(db: Session, entry: WoundEntry, image_bytes: bytes, *, kind: str = "closeup") -> WoundPhoto:
    """Store a photo for an entry. Raises wound_store.PhotoRejected or TooManyPhotos."""
    if len(entry.photos) >= wound_store.MAX_PHOTOS_PER_ENTRY:
        raise TooManyPhotos(f"An entry holds at most {wound_store.MAX_PHOTOS_PER_ENTRY} photos.")
    name = wound_store.save(image_bytes)
    p = WoundPhoto(entry_id=entry.id, path=name, kind=kind)
    db.add(p)
    db.commit()
    db.refresh(p)
    return p
