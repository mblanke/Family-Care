from datetime import datetime, timedelta, UTC
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.models.contact import Contact
from app.models.note import Note
from app.models.person import Person
from app.services import auth, care_brain
import app.models  # noqa: F401


@pytest.fixture()
def env():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    db = TS()
    auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    auth.create_user(db, username="kid", password="pw", display_name="Kid", role="family")
    auth.create_user(db, username="dad", password="pw", display_name="Dad", role="parent")
    db.add_all([Person(name="Dad", slug="dad", color="#1f6feb"),
                Person(name="Mom", slug="mom", color="#a371f7", sort_order=1)])
    db.commit()
    db.close()

    def override():
        s = TS()
        try:
            yield s
        finally:
            s.close()

    _app.dependency_overrides[get_db] = override
    c = TestClient(_app)
    c.sessions = TS
    yield c
    _app.dependency_overrides.clear()


def _login(c, u):
    c.post("/api/auth/logout")
    assert c.post("/api/auth/login", json={"username": u, "password": "pw"}).status_code == 200


STAY = {"hospital": "General", "ward": "4 West", "room": "12", "ward_phone": "613-555-0100",
        "reason": "Fall at home", "admitted_on": "2026-11-08"}


# ---- care log on notes ------------------------------------------------------

def test_note_defaults_to_plain_kind(env):
    _login(env, "kid")
    n = env.post("/api/people/1/notes", json={"body": "hello"}).json()
    assert n["kind"] == "note" and n["staff_name"] is None and n["resolved_at"] is None


def test_care_log_kinds_and_filter(env):
    _login(env, "kid")
    env.post("/api/people/1/notes", json={"body": "Hip X-ray clear", "kind": "update", "staff_name": " Dr. Roy "})
    env.post("/api/people/1/notes", json={"body": "When can he walk?", "kind": "question"})
    env.post("/api/people/1/notes", json={"body": "Slipped in bathroom", "kind": "fall",
                                          "occurred_at": "2026-11-08T06:30:00"})
    env.post("/api/people/2/notes", json={"body": "Mom question", "kind": "question"})
    all_dad = env.get("/api/people/1/notes").json()
    assert len(all_dad) == 3
    updates = env.get("/api/people/1/notes?kind=update").json()
    assert [u["staff_name"] for u in updates] == ["Dr. Roy"]
    falls = env.get("/api/people/1/notes?kind=fall").json()
    assert falls[0]["occurred_at"] == "2026-11-08T06:30:00"
    assert len(env.get("/api/people/2/notes?kind=question").json()) == 1


def test_unknown_kind_rejected(env):
    _login(env, "kid")
    assert env.post("/api/people/1/notes", json={"body": "x", "kind": "diagnosis"}).status_code == 422
    assert env.get("/api/people/1/notes?kind=diagnosis").status_code == 422


def test_overlong_staff_name_rejected(env):
    _login(env, "kid")
    r = env.post("/api/people/1/notes", json={"body": "x", "kind": "update", "staff_name": "n" * 121})
    assert r.status_code == 422


def test_resolve_and_reopen_question(env):
    _login(env, "kid")
    q = env.post("/api/people/1/notes", json={"body": "Physio plan?", "kind": "question"}).json()
    r = env.post(f"/api/notes/{q['id']}/resolve", json={"resolved": True})
    assert r.status_code == 200 and r.json()["resolved_at"] is not None
    r = env.post(f"/api/notes/{q['id']}/resolve", json={"resolved": False})
    assert r.json()["resolved_at"] is None


def test_resolve_only_for_resolvable_kinds(env):
    _login(env, "kid")
    n = env.post("/api/people/1/notes", json={"body": "plain"}).json()
    assert env.post(f"/api/notes/{n['id']}/resolve", json={}).status_code == 422
    assert env.post("/api/notes/999/resolve", json={}).status_code == 404


# ---- stays ------------------------------------------------------------------

def test_stay_create_list_discharge(env):
    _login(env, "kid")
    s = env.post("/api/people/1/stays", json=STAY)
    assert s.status_code == 200 and s.json()["discharged_on"] is None
    sid = s.json()["id"]
    assert env.get("/api/people/1/stays").json()[0]["hospital"] == "General"
    assert env.get("/api/people/2/stays").json() == []
    r = env.put(f"/api/stays/{sid}", json={**STAY, "room": "14", "discharged_on": "2026-11-12"})
    assert r.status_code == 200 and r.json()["room"] == "14" and r.json()["discharged_on"] == "2026-11-12"


def test_stay_validation(env):
    _login(env, "kid")
    assert env.post("/api/people/1/stays", json={**STAY, "hospital": "  "}).status_code == 422
    assert env.post("/api/people/1/stays", json={**STAY, "discharged_on": "2026-11-01"}).status_code == 422
    assert env.post("/api/people/999/stays", json=STAY).status_code == 404
    assert env.put("/api/stays/999", json=STAY).status_code == 404


def test_parent_can_read_but_not_write_stays_or_profile(env):
    _login(env, "dad")
    assert env.get("/api/people/1/stays").status_code == 200
    assert env.post("/api/people/1/stays", json=STAY).status_code == 403
    assert env.put("/api/people/1/profile", json={"allergies": "x"}).status_code == 403


def test_stays_require_login(env):
    assert env.get("/api/people/1/stays").status_code == 401
    assert env.get("/api/people/1/summary").status_code == 401


# ---- profile ----------------------------------------------------------------

def test_profile_set_and_clear(env):
    _login(env, "admin")
    r = env.put("/api/people/1/profile", json={"date_of_birth": "1940-02-03", "allergies": " Penicillin ",
                                               "conditions": "Hypertension", "mobility_notes": "Walker"})
    assert r.status_code == 200 and r.json()["allergies"] == "Penicillin"
    people = env.get("/api/people").json()
    assert people[0]["date_of_birth"] == "1940-02-03" and people[1]["allergies"] is None
    r = env.put("/api/people/1/profile", json={"allergies": ""})
    assert r.json()["allergies"] is None and r.json()["date_of_birth"] is None
    assert env.put("/api/people/999/profile", json={}).status_code == 404
    assert env.put("/api/people/1/profile", json={"conditions": "c" * 2001}).status_code == 422


# ---- summary ----------------------------------------------------------------

def test_summary_empty_person(env):
    _login(env, "dad")
    s = env.get("/api/people/2/summary").json()
    assert s["person"]["name"] == "Mom" and s["current_stay"] is None
    assert s["medications"] == [] and s["falls"] == [] and s["bp_readings"] == [] and s["bp_target"] is None
    assert env.get("/api/people/999/summary").status_code == 404


def test_summary_gathers_everything_for_one_person(env):
    _login(env, "admin")
    env.put("/api/people/1/profile", json={"allergies": "Penicillin"})
    env.post("/api/people/1/stays", json=STAY)
    env.post("/api/people/1/medications", json={"name": "Amlodipine", "dose": "5 mg"})
    stopped = env.post("/api/people/1/medications", json={"name": "Old", "dose": "1 mg"}).json()
    env.post(f"/api/medications/{stopped['id']}/stop", json={})
    env.post("/api/people/2/medications", json={"name": "MomMed", "dose": "1 mg"})
    for i in range(7):
        env.post("/api/people/1/bp", json={"systolic": 120 + i, "diastolic": 80})
    env.post("/api/people/1/notes", json={"body": "Slipped", "kind": "fall"})
    env.post("/api/people/2/notes", json={"body": "Mom fell", "kind": "fall"})
    q1 = env.post("/api/people/1/notes", json={"body": "Q1", "kind": "question"}).json()
    env.post("/api/people/1/notes", json={"body": "Q2", "kind": "question"})
    env.post(f"/api/notes/{q1['id']}/resolve", json={"resolved": True})
    env.post("/api/contacts", json={"name": "911", "role": "paramedics", "phone": "911", "is_emergency": True})
    env.post("/api/contacts", json={"name": "Ward nurse", "role": "nurse", "phone": "1", "person_id": 1})
    env.post("/api/contacts", json={"name": "Mom's physio", "role": "physiotherapist", "phone": "2", "person_id": 2})

    # A fall older than the 90-day window must not appear.
    db = env.sessions()
    db.add(Note(person_id=1, author_user_id=1, body="Old fall", kind="fall",
                created_at=datetime.now(UTC).replace(tzinfo=None) - timedelta(days=120)))
    db.commit(); db.close()

    s = env.get("/api/people/1/summary").json()
    assert s["person"]["allergies"] == "Penicillin"
    assert s["current_stay"]["hospital"] == "General"
    assert [m["name"] for m in s["medications"]] == ["Amlodipine"]
    assert {c["change_type"] for c in s["medication_changes"]} == {"added", "stopped"}
    assert len(s["bp_readings"]) == 5 and s["bp_readings"][0]["systolic"] == 126
    assert [f["body"] for f in s["falls"]] == ["Slipped"]
    assert [q["body"] for q in s["open_questions"]] == ["Q2"]
    assert [c["name"] for c in s["contacts"]] == ["911", "Ward nurse"]


def test_new_contact_roles_accepted(env):
    _login(env, "kid")
    for role in ("nurse", "social_worker", "physiotherapist", "hospital_ward"):
        assert env.post("/api/contacts", json={"name": role, "role": role, "phone": "1"}).status_code == 200
    assert env.post("/api/contacts", json={"name": "x", "role": "wizard", "phone": "1"}).status_code == 422


# ---- care feed --------------------------------------------------------------

def test_care_feed_shows_stay_and_open_questions(env):
    _login(env, "kid")
    kinds = lambda: [n["kind"] for n in env.get("/api/care/feed").json()["nudges"]]
    assert "in_hospital" not in kinds() and "questions_open" not in kinds()
    sid = env.post("/api/people/1/stays", json=STAY).json()["id"]
    q = env.post("/api/people/1/notes", json={"body": "Q", "kind": "question"}).json()
    nudges = {n["kind"]: n for n in env.get("/api/care/feed").json()["nudges"]}
    assert nudges["in_hospital"]["title"] == "Dad is in hospital"
    assert "General, 4 West, room 12" in nudges["in_hospital"]["body"]
    assert nudges["questions_open"]["title"] == "Dad: 1 question to ask"
    env.put(f"/api/stays/{sid}", json={**STAY, "discharged_on": "2026-11-12"})
    env.post(f"/api/notes/{q['id']}/resolve", json={"resolved": True})
    assert "in_hospital" not in kinds() and "questions_open" not in kinds()


# ---- review follow-ups ------------------------------------------------------

def test_aware_occurred_at_is_converted_to_family_local_time(env):
    _login(env, "kid")
    # 14:00 UTC on Nov 9 is 09:00 in America/Toronto (the default app timezone).
    n = env.post("/api/people/1/notes", json={"body": "x", "kind": "fall", "occurred_at": "2026-11-09T14:00:00Z"}).json()
    assert n["occurred_at"] == "2026-11-09T09:00:00"
    n = env.post("/api/people/1/notes", json={"body": "x", "kind": "fall", "occurred_at": "2026-11-09T14:00:00"}).json()
    assert n["occurred_at"] == "2026-11-09T14:00:00"


def test_only_one_open_stay_per_person(env):
    _login(env, "kid")
    first = env.post("/api/people/1/stays", json=STAY).json()
    assert env.post("/api/people/1/stays", json=STAY).status_code == 422
    # A past (already discharged) stay can still be recorded, and Mom is unaffected.
    past = env.post("/api/people/1/stays", json={**STAY, "admitted_on": "2026-01-02", "discharged_on": "2026-01-05"})
    assert past.status_code == 200
    assert env.post("/api/people/2/stays", json=STAY).status_code == 200
    # Re-opening the past stay while another is open is refused; editing the open one is fine.
    assert env.put(f"/api/stays/{past.json()['id']}", json={**STAY, "admitted_on": "2026-01-02"}).status_code == 422
    assert env.put(f"/api/stays/{first['id']}", json={**STAY, "room": "9"}).status_code == 200


def test_future_birth_date_rejected(env):
    _login(env, "admin")
    assert env.put("/api/people/1/profile", json={"date_of_birth": "2999-01-01"}).status_code == 422


def test_question_nudge_key_changes_only_when_a_question_is_added(env):
    _login(env, "kid")
    key = lambda: next(n["key"] for n in env.get("/api/care/feed").json()["nudges"] if n["kind"] == "questions_open")
    env.post("/api/people/1/notes", json={"body": "Q1", "kind": "question"})
    k1 = key()
    assert key() == k1                      # stable while nothing changes (pushed once)
    env.post("/api/people/1/notes", json={"body": "Q2", "kind": "question"})
    assert key() != k1                      # a new question is worth one more push


def test_unknown_person_lists_are_empty_not_errors(env):
    _login(env, "kid")
    assert env.get("/api/people/999/stays").json() == []
    assert env.get("/api/people/999/notes").json() == []
