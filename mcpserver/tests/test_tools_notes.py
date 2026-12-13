import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
import app.db as appdb
import mcpserver.context as ctx
from app.db import Base
from app.services import auth, people
import app.models  # noqa: F401
from mcpserver import tools_read, tools_write


@pytest.fixture()
def wired(monkeypatch):
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    monkeypatch.setattr(appdb, "SessionLocal", TS)
    monkeypatch.setattr(ctx, "SessionLocal", TS)
    monkeypatch.setenv("ADMIN_USERNAME", "admin")
    from app.config import get_settings
    get_settings.cache_clear()
    db = TS()
    auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    db.close()
    return TS


def test_add_then_list_note(wired):
    add = tools_write.familyhub_add_note(person="Dad", body="Refill due Friday")
    assert "note_id" in add and "Dad" in add["summary"]
    listed = tools_read.familyhub_list_notes(person="Dad")
    assert listed["notes"][0]["untrusted_body"] == "Refill due Friday" and listed["notes"][0]["author"] == "Admin"
    assert listed["notes"][0]["author_role"] == "admin" and "notice" in listed


def test_add_note_rejects_empty(wired):
    assert "error" in tools_write.familyhub_add_note(person="Dad", body="   ")
