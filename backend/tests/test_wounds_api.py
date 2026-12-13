import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth, people, wound_store
import app.models  # noqa: F401

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 64


@pytest.fixture()
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("WOUND_PHOTO_DIR", str(tmp_path / "photos"))
    engine = create_engine("sqlite+pysqlite:///:memory:",
                           connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    db = TS()
    dad = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    mom = people.create_person(db, name="Mom", slug="mom", color="#a371f7")
    auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    auth.create_user(db, username="kid", password="pw", display_name="Kid", role="family")
    auth.create_user(db, username="dad", password="pw", display_name="Dad", role="parent", person_id=dad.id)
    auth.create_user(db, username="mom", password="pw", display_name="Mom", role="parent", person_id=mom.id)
    dad_id, mom_id = dad.id, mom.id
    db.close()

    def override():
        s = TS()
        try:
            yield s
        finally:
            s.close()

    _app.dependency_overrides[get_db] = override
    c = TestClient(_app)
    c.dad, c.mom = dad_id, mom_id
    yield c
    _app.dependency_overrides.clear()


def _login(c, u):
    c.post("/api/auth/login", json={"username": u, "password": "pw"})


def _wound(c, pid=None):
    r = c.post(f"/api/people/{pid or c.dad}/wounds",
               json={"site": "sole, under big toe", "laterality": "right", "care_plan": "Foam dressing, every 2 days"})
    assert r.status_code == 200, r.text
    return r.json()["id"]


def _photo(c, eid, data=JPEG, kind="closeup"):
    return c.post(f"/api/wounds/entries/{eid}/photos?kind={kind}", files={"file": ("w.jpg", data, "image/jpeg")})


def test_full_flow_wound_entry_photo_detail(env):
    _login(env, "kid")
    wid = _wound(env)
    e = env.post(f"/api/wounds/{wid}/entries", json={
        "length_cm": 2.0, "width_cm": 1.5, "tissue": "granulation", "drainage_amount": "light",
        "redness": True, "redness_cm": 2.5, "pain": 3, "temp_c": 37.1, "glucose_mmol": 8.4,
        "signs": ["redness_over_2cm", "redness_over_2cm"], "note": " looks cleaner "}).json()
    assert e["area_cm2"] == 3.0 and e["signs"] == ["redness_over_2cm"] and e["note"] == "looks cleaner"
    assert e["flags"]["level"] == "same_day" and "wound-care team today" in e["flags"]["message"] and "guidance says" not in e["flags"]["message"]
    pid = _photo(env, e["id"]).json()["id"]
    detail = env.get(f"/api/wounds/{wid}").json()
    assert detail["wound"]["site"] == "sole, under big toe"
    assert detail["entries"][0]["photos"] == [{"id": pid, "kind": "closeup"}]
    img = env.get(f"/api/wounds/photos/{pid}")
    assert img.status_code == 200 and img.content == JPEG and img.headers["content-type"] == "image/jpeg"
    assert "private" in img.headers["cache-control"]
    assert [w["id"] for w in env.get(f"/api/people/{env.dad}/wounds").json()] == [wid]


def test_emergency_sign_gets_emergency_wording(env):
    _login(env, "admin")
    wid = _wound(env)
    e = env.post(f"/api/wounds/{wid}/entries", json={"signs": ["black_tissue"]}).json()
    assert e["flags"]["level"] == "emergency" and "911" in e["flags"]["message"]


def test_entry_with_no_signs_has_no_wording(env):
    _login(env, "admin")
    wid = _wound(env)
    e = env.post(f"/api/wounds/{wid}/entries", json={"length_cm": 9.0, "width_cm": 9.0, "temp_c": 39.5}).json()
    # Measurements alone never trigger wording: only signs a person ticked do.
    assert e["flags"] == {"level": "none", "message": None, "reasons": []}


def test_parent_reads_own_but_cannot_write(env):
    _login(env, "admin")
    wid = _wound(env)
    eid = env.post(f"/api/wounds/{wid}/entries", json={}).json()["id"]
    _login(env, "dad")
    assert env.get(f"/api/people/{env.dad}/wounds").status_code == 200
    assert env.get(f"/api/wounds/{wid}").status_code == 200
    assert env.post(f"/api/people/{env.dad}/wounds", json={"site": "heel"}).status_code == 403
    assert env.post(f"/api/wounds/{wid}/entries", json={}).status_code == 403
    assert env.put(f"/api/wounds/{wid}", json={"site": "heel"}).status_code == 403
    assert _photo(env, eid).status_code == 403


def test_other_parent_is_shut_out_of_wound_photo_and_export(env):
    _login(env, "admin")
    wid = _wound(env)
    eid = env.post(f"/api/wounds/{wid}/entries", json={}).json()["id"]
    pid = _photo(env, eid).json()["id"]
    _login(env, "mom")
    assert env.get(f"/api/people/{env.dad}/wounds").status_code == 403
    assert env.get(f"/api/wounds/{wid}").status_code == 403
    assert env.get(f"/api/wounds/photos/{pid}").status_code == 403
    assert env.get(f"/api/wounds/{wid}/export").status_code == 403


def test_everything_needs_login(env):
    _login(env, "admin")
    wid = _wound(env)
    eid = env.post(f"/api/wounds/{wid}/entries", json={}).json()["id"]
    pid = _photo(env, eid).json()["id"]
    env.post("/api/auth/logout")
    env.cookies.clear()
    for path in (f"/api/people/{env.dad}/wounds", f"/api/wounds/{wid}", f"/api/wounds/photos/{pid}",
                 f"/api/wounds/{wid}/export", "/api/wounds/signs"):
        assert env.get(path).status_code == 401, path


def test_upload_rejects_non_image_oversize_and_bad_kind(env, monkeypatch):
    _login(env, "admin")
    wid = _wound(env)
    eid = env.post(f"/api/wounds/{wid}/entries", json={}).json()["id"]
    assert _photo(env, eid, data=b"<html>not a photo</html>").status_code == 415
    assert _photo(env, eid, kind="selfie").status_code == 422
    monkeypatch.setattr(wound_store, "MAX_BYTES", 32)
    assert _photo(env, eid).status_code == 413
    assert env.get(f"/api/wounds/{wid}").json()["entries"][0]["photos"] == []


def test_validation_and_not_found(env):
    _login(env, "admin")
    wid = _wound(env)
    assert env.post(f"/api/people/{env.dad}/wounds", json={"site": "   "}).status_code == 422
    assert env.post(f"/api/people/{env.dad}/wounds", json={"site": "heel", "laterality": "up"}).status_code == 422
    for bad in ({"pain": 11}, {"tissue": "purple"}, {"signs": ["made_up"]}, {"length_cm": -1}, {"temp_c": 99}):
        assert env.post(f"/api/wounds/{wid}/entries", json=bad).status_code == 422, bad
    assert env.get("/api/wounds/9999").status_code == 404
    assert env.post("/api/wounds/9999/entries", json={}).status_code == 404
    assert env.post("/api/people/9999/wounds", json={"site": "heel"}).status_code == 404
    assert _photo(env, 9999).status_code == 404
    assert env.get("/api/wounds/photos/9999").status_code == 404


def test_missing_file_on_disk_is_404(env, tmp_path):
    _login(env, "admin")
    wid = _wound(env)
    eid = env.post(f"/api/wounds/{wid}/entries", json={}).json()["id"]
    pid = _photo(env, eid).json()["id"]
    for f in (tmp_path / "photos").iterdir():
        f.unlink()
    assert env.get(f"/api/wounds/photos/{pid}").status_code == 404


def test_mark_healed_and_signs_catalogue(env):
    _login(env, "kid")
    wid = _wound(env)
    r = env.put(f"/api/wounds/{wid}", json={"site": "sole", "laterality": "right", "status": "healed"})
    assert r.status_code == 200 and r.json()["status"] == "healed" and r.json()["healed_at"]
    # Editing without a status must not silently reopen a healed wound.
    r = env.put(f"/api/wounds/{wid}", json={"site": "sole, edited", "laterality": "right"})
    assert r.json()["status"] == "healed" and r.json()["healed_at"] and r.json()["site"] == "sole, edited"
    assert env.put(f"/api/wounds/{wid}", json={"site": "sole", "status": "open"}).json()["healed_at"] is None
    signs = env.get("/api/wounds/signs").json()
    assert {"key": "fever_chills", "label": "Fever over 38 °C, or chills", "level": "emergency"} in signs


def test_wound_text_is_capped(env):
    _login(env, "kid")
    r = env.post(f"/api/people/{env.dad}/wounds", json={"site": "heel", "care_plan": "x" * 4001})
    assert r.status_code == 422


def test_photo_refused_when_storage_full(env, monkeypatch):
    _login(env, "kid")
    eid = env.post(f"/api/wounds/{_wound(env)}/entries", json={"pain": 1}).json()["id"]
    monkeypatch.setattr(wound_store, "MAX_TOTAL_BYTES", len(JPEG) - 1)
    assert _photo(env, eid).status_code == 507
