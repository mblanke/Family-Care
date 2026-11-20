from datetime import date, datetime, UTC
from sqlalchemy import ForeignKey, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db import Base


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class Wound(Base):
    """One wound being followed. Set once; the care plan is copied from the care team."""
    __tablename__ = "wounds"
    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id"), nullable=False, index=True)
    site: Mapped[str] = mapped_column(nullable=False)          # free text, e.g. "sole, under big toe"
    laterality: Mapped[str] = mapped_column(default="na", nullable=False)  # left | right | na
    first_noticed: Mapped[date | None] = mapped_column(nullable=True)
    cause: Mapped[str | None] = mapped_column(nullable=True)
    care_plan: Mapped[str | None] = mapped_column(nullable=True)  # dressing, change frequency, offloading
    status: Mapped[str] = mapped_column(default="open", nullable=False)   # open | healed
    healed_at: Mapped[datetime | None] = mapped_column(nullable=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)

    entries: Mapped[list["WoundEntry"]] = relationship(
        back_populates="wound", order_by="WoundEntry.recorded_at.desc(), WoundEntry.id.desc()"
    )


class WoundEntry(Base):
    """One observation, normally at a dressing change. Append-only: corrections are new entries."""
    __tablename__ = "wound_entries"
    id: Mapped[int] = mapped_column(primary_key=True)
    wound_id: Mapped[int] = mapped_column(ForeignKey("wounds.id"), nullable=False, index=True)
    recorded_at: Mapped[datetime] = mapped_column(default=_now, nullable=False, index=True)
    recorded_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    source: Mapped[str] = mapped_column(default="caregiver", nullable=False)  # caregiver | clinic
    length_cm: Mapped[float | None] = mapped_column(nullable=True)   # longest, head-to-toe
    width_cm: Mapped[float | None] = mapped_column(nullable=True)    # widest, perpendicular
    depth_cm: Mapped[float | None] = mapped_column(nullable=True)    # clinic visits only
    tissue: Mapped[str | None] = mapped_column(nullable=True)
    drainage_amount: Mapped[str | None] = mapped_column(nullable=True)
    drainage_colour: Mapped[str | None] = mapped_column(nullable=True)
    odour: Mapped[bool | None] = mapped_column(nullable=True)
    redness: Mapped[bool | None] = mapped_column(nullable=True)
    redness_cm: Mapped[float | None] = mapped_column(nullable=True)  # how far from the wound edge
    warmth: Mapped[bool | None] = mapped_column(nullable=True)
    swelling: Mapped[bool | None] = mapped_column(nullable=True)
    maceration: Mapped[bool | None] = mapped_column(nullable=True)
    pain: Mapped[int | None] = mapped_column(nullable=True)          # 0-10
    temp_c: Mapped[float | None] = mapped_column(nullable=True)
    glucose_mmol: Mapped[float | None] = mapped_column(nullable=True)
    dressing: Mapped[str | None] = mapped_column(nullable=True)
    offloading_worn: Mapped[bool | None] = mapped_column(nullable=True)
    signs: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)  # warning-sign keys ticked
    clinician_note: Mapped[str | None] = mapped_column(nullable=True)  # what the clinician said, verbatim
    note: Mapped[str | None] = mapped_column(nullable=True)

    wound: Mapped[Wound] = relationship(back_populates="entries")
    photos: Mapped[list["WoundPhoto"]] = relationship(back_populates="entry", order_by="WoundPhoto.id")


class WoundPhoto(Base):
    __tablename__ = "wound_photos"
    id: Mapped[int] = mapped_column(primary_key=True)
    entry_id: Mapped[int] = mapped_column(ForeignKey("wound_entries.id"), nullable=False, index=True)
    path: Mapped[str] = mapped_column(nullable=False)   # file name inside WOUND_PHOTO_DIR
    kind: Mapped[str] = mapped_column(default="closeup", nullable=False)  # closeup | context
    created_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)

    entry: Mapped[WoundEntry] = relationship(back_populates="photos")
