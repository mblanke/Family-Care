from tests.test_wounds_api import env, _login, _wound, _photo  # noqa: F401  (shared fixture + helpers)


def test_export_lists_entries_oldest_first_with_photos_and_trend(env):
    _login(env, "admin")
    assert env.put(f"/api/people/{env.dad}/profile", json={"date_of_birth": "1948-03-09"}).status_code == 200
    wid = _wound(env)
    env.post(f"/api/wounds/{wid}/entries", json={"recorded_at": "2026-11-08T09:00:00", "length_cm": 1.5, "width_cm": 1.0})
    first = env.post(f"/api/wounds/{wid}/entries", json={
        "recorded_at": "2026-11-01T09:00:00", "length_cm": 2.0, "width_cm": 1.5, "tissue": "slough",
        "drainage_amount": "moderate", "drainage_colour": "yellow_green", "odour": True,
        "redness": True, "redness_cm": 2.5, "signs": ["redness_over_2cm"], "source": "clinic", "depth_cm": 0.3}).json()
    pid = _photo(env, first["id"]).json()["id"]
    r = env.get(f"/api/wounds/{wid}/export")
    assert r.status_code == 200 and "text/html" in r.headers["content-type"]
    html = r.text
    assert "Wound record — Dad" in html and "Date of birth: 1948-03-09" in html
    assert "Right sole, under big toe" in html and "Foam dressing, every 2 days" in html
    assert html.index("2026-11-01 09:00 (clinic)") < html.index("2026-11-08 09:00")
    assert "moderate, yellow-green, odour" in html and "redness 2.5 cm" in html
    assert "Redness more than 2 cm from the wound edge" in html
    assert f'src="/api/wounds/photos/{pid}"' in html
    assert "<polyline" in html and "not medical advice" in html


def test_export_escapes_free_text(env):
    _login(env, "admin")
    wid = env.post(f"/api/people/{env.dad}/wounds",
                   json={"site": "<script>alert(1)</script>", "care_plan": "<b>bold</b>"}).json()["id"]
    env.post(f"/api/wounds/{wid}/entries", json={"note": "<img src=x onerror=1>", "dressing": "a & b"})
    html = env.get(f"/api/wounds/{wid}/export").text
    assert "<script>alert(1)</script>" not in html and "&lt;script&gt;" in html
    assert "<b>bold</b>" not in html and "<img src=x" not in html and "a &amp; b" in html


def test_export_of_empty_wound_has_no_trend_or_photos(env):
    _login(env, "admin")
    wid = _wound(env)
    html = env.get(f"/api/wounds/{wid}/export").text
    assert "0 entries" in html and "<polyline" not in html and "<h2>Photos</h2>" not in html


def test_export_leaves_size_blank_when_unmeasured_and_marks_a_missing_side(env):
    _login(env, "admin")
    wid = _wound(env)
    env.post(f"/api/wounds/{wid}/entries", json={"recorded_at": "2026-11-01T09:00:00"})
    env.post(f"/api/wounds/{wid}/entries", json={"recorded_at": "2026-11-02T09:00:00", "length_cm": 2.0})
    html = env.get(f"/api/wounds/{wid}/export").text
    assert "<td>2026-11-01 09:00</td><td></td><td></td>" in html
    assert "<td>2 × ?</td>" in html
