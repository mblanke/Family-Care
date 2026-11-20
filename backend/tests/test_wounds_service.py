import pytest
from datetime import datetime
from app.services import auth, people, wound_store, wounds

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64


@pytest.fixture()
def ctx(db, tmp_path, monkeypatch):
    monkeypatch.setenv("WOUND_PHOTO_DIR", str(tmp_path / "photos"))
    user = auth.create_user(db, username="a", password="pw", display_name="A", role="admin")
    dad = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    wound = wounds.create_wound(db, person_id=dad.id, site="  sole, under big toe ", laterality="right",
                                created_by=user.id, care_plan=" ")
    return db, user, dad, wound, tmp_path / "photos"


def test_create_trims_and_blanks_become_null(ctx):
    _, _, _, wound, _ = ctx
    assert wound.site == "sole, under big toe" and wound.care_plan is None and wound.status == "open"


def test_entries_come_back_newest_first_with_area(ctx):
    db, user, _, wound, _ = ctx
    wounds.log_entry(db, wound, recorded_by=user.id, recorded_at=datetime(2026, 11, 1, 9), length_cm=2.0, width_cm=1.5)
    wounds.log_entry(db, wound, recorded_by=user.id, recorded_at=datetime(2026, 11, 8, 9), length_cm=1.8)
    db.refresh(wound)
    newest, oldest = wound.entries
    assert newest.recorded_at.day == 8 and wounds.area_cm2(newest) is None
    assert wounds.area_cm2(oldest) == 3.0


def test_marking_healed_stamps_and_reopening_clears(ctx):
    db, _, _, wound, _ = ctx
    base = dict(site=wound.site, laterality="right", first_noticed=None, cause=None, care_plan=None)
    wounds.update_wound(db, wound, **base, status="healed")
    assert wound.status == "healed" and wound.healed_at is not None
    wounds.update_wound(db, wound, **base, status="open")
    assert wound.healed_at is None


def test_open_wounds_list_before_healed(ctx):
    db, user, dad, wound, _ = ctx
    base = dict(site="heel", laterality="left", first_noticed=None, cause=None, care_plan=None)
    wounds.update_wound(db, wound, **base, status="healed")
    newer = wounds.create_wound(db, person_id=dad.id, site="shin", created_by=user.id)
    assert [w.id for w in wounds.list_wounds(db, dad.id)] == [newer.id, wound.id]


def test_photo_is_stored_and_resolves(ctx):
    db, user, _, wound, photo_dir = ctx
    entry = wounds.log_entry(db, wound, recorded_by=user.id)
    photo = wounds.add_photo(db, entry, PNG, kind="context")
    path, media = wound_store.resolve(photo.path)
    assert media == "image/png" and (photo_dir / photo.path).read_bytes() == PNG and path.endswith(".png")


@pytest.mark.parametrize("data", [b"", b"GIF89a....", b"<html>", b"%PDF-1.7"])
def test_non_images_are_rejected_and_nothing_is_written(ctx, data):
    db, user, _, wound, photo_dir = ctx
    entry = wounds.log_entry(db, wound, recorded_by=user.id)
    with pytest.raises(wound_store.PhotoRejected):
        wounds.add_photo(db, entry, data)
    assert not photo_dir.exists() or not list(photo_dir.iterdir())
    assert entry.photos == []


def test_oversize_photo_rejected(ctx, monkeypatch):
    db, user, _, wound, _ = ctx
    monkeypatch.setattr(wound_store, "MAX_BYTES", 32)
    entry = wounds.log_entry(db, wound, recorded_by=user.id)
    with pytest.raises(wound_store.PhotoRejected):
        wounds.add_photo(db, entry, JPEG)


def test_photo_cap_per_entry(ctx, monkeypatch):
    db, user, _, wound, _ = ctx
    monkeypatch.setattr(wound_store, "MAX_PHOTOS_PER_ENTRY", 2)
    entry = wounds.log_entry(db, wound, recorded_by=user.id)
    wounds.add_photo(db, entry, JPEG)
    wounds.add_photo(db, entry, JPEG)
    db.refresh(entry)
    with pytest.raises(wounds.TooManyPhotos):
        wounds.add_photo(db, entry, JPEG)


@pytest.mark.parametrize("name", ["../etc/passwd", "a/b.jpg", "noext", "x.exe", ".jpg", "missing.jpg"])
def test_resolve_refuses_foreign_or_missing_names(ctx, name):
    assert wound_store.resolve(name) is None
