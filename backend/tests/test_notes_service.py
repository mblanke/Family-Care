from datetime import datetime, timedelta, UTC
from app.services import notes, people, auth
import pytest


def _seed(db):
    p = people.create_person(db, name="Mom", slug="mom", color="#a855f7")
    admin = auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    parent = auth.create_user(db, username="momuser", password="pw", display_name="Mom", role="parent")
    return p, admin, parent


def test_create_and_list_newest_first(db):
    p, admin, parent = _seed(db)
    notes.create(db, person_id=p.id, author_id=admin.id, body="First")
    notes.create(db, person_id=p.id, author_id=parent.id, body="Second")
    rows = notes.list_for_person(db, p.id)
    assert [r["body"] for r in rows] == ["Second", "First"]
    assert rows[0]["author_name"] == "Mom"


def test_create_trims_and_rejects_empty(db):
    p, admin, _ = _seed(db)
    assert notes.create(db, person_id=p.id, author_id=admin.id, body="  hi  ")["body"] == "hi"
    with pytest.raises(notes.NoteError):
        notes.create(db, person_id=p.id, author_id=admin.id, body="   ")


def test_create_rejects_overlong(db):
    p, admin, _ = _seed(db)
    with pytest.raises(notes.NoteError):
        notes.create(db, person_id=p.id, author_id=admin.id, body="x" * 2001)


def test_delete_permission(db):
    p, admin, parent = _seed(db)
    n = notes.create(db, person_id=p.id, author_id=parent.id, body="mine")
    other = auth.create_user(db, username="dad", password="pw", display_name="Dad", role="parent")
    assert notes.delete(db, note_id=n["id"], requester_id=other.id, requester_role="parent") == "forbidden"
    assert notes.delete(db, note_id=n["id"], requester_id=parent.id, requester_role="parent") == "deleted"
    assert notes.delete(db, note_id=999, requester_id=admin.id, requester_role="admin") == "not_found"


def test_admin_can_delete_anyones(db):
    p, admin, parent = _seed(db)
    n = notes.create(db, person_id=p.id, author_id=parent.id, body="theirs")
    assert notes.delete(db, note_id=n["id"], requester_id=admin.id, requester_role="admin") == "deleted"


def test_count_recent(db):
    p, admin, _ = _seed(db)
    notes.create(db, person_id=p.id, author_id=admin.id, body="new")
    past = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=24)
    future = datetime.now(UTC).replace(tzinfo=None) + timedelta(hours=1)
    assert notes.count_recent(db, since=past) == 1
    assert notes.count_recent(db, since=future) == 0
