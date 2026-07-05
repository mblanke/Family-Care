from datetime import date, timedelta
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base
from app.services import auth, people, medications as meds, med_admin as svc
import app.models  # noqa: F401

END = date(2026, 6, 30)


@pytest.fixture()
def db():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    yield s
    s.close()


@pytest.fixture()
def env(db):
    u = auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    meds.add_med(db, person_id=p.id, name="Amlodipine", dose="10 mg", slot="morning",
                 recorded_by=u.id, times={"morning": 1.0})
    meds.add_med(db, person_id=p.id, name="Metformin", dose="500 mg", slot="evening",
                 recorded_by=u.id, times={"evening": 1.0})
    db.commit()
    return {"db": db, "user": u, "person": p}


def test_adherence_counts_taken_vs_due(env):
    db, u, p = env["db"], env["user"], env["person"]
    # Full day two days ago, partial yesterday, nothing today.
    for slot in ("morning", "evening"):
        svc.mark_slot_taken(db, person_id=p.id, slot=slot, on=END - timedelta(days=2), recorded_by=u.id)
    svc.mark_slot_taken(db, person_id=p.id, slot="morning", on=END - timedelta(days=1), recorded_by=u.id)

    days = svc.adherence_summary(db, person_id=p.id, end=END, days=3)
    assert [(d["taken"], d["due"]) for d in days] == [(2, 2), (1, 2), (0, 2)]
    assert days[0]["on"] == END - timedelta(days=2)  # oldest first
    assert days[-1]["on"] == END


def test_adherence_excludes_prn_meds(env):
    db, u, p = env["db"], env["user"], env["person"]
    meds.add_med(db, person_id=p.id, name="Tylenol", dose="500 mg", slot="noon",
                 recorded_by=u.id, times={"noon": 1.0}, prn=True)
    days = svc.adherence_summary(db, person_id=p.id, end=END, days=1)
    assert days[0]["due"] == 2  # PRN noon slot doesn't count


def test_adherence_ignores_marks_outside_current_regimen(env):
    db, u, p = env["db"], env["user"], env["person"]
    # A mark for a slot with no scheduled med (e.g. med since stopped) can't exceed due.
    svc.mark_slot_taken(db, person_id=p.id, slot="bedtime", on=END, recorded_by=u.id)
    days = svc.adherence_summary(db, person_id=p.id, end=END, days=1)
    assert days[0] == {"on": END, "due": 2, "taken": 0}


def test_adherence_window_length_and_empty_person(env):
    db = env["db"]
    p2 = people.create_person(db, name="Mom", slug="mom", color="#a855f7")
    db.commit()
    days = svc.adherence_summary(db, person_id=p2.id, end=END, days=7)
    assert len(days) == 7
    assert all(d["due"] == 0 and d["taken"] == 0 for d in days)
