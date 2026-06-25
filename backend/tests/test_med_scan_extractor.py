import pytest
from app.services import med_scan


def test_parse_candidates_reads_schedule_grid_with_halves():
    payload = {"medications": [
        {"name": "Allopurinol", "dose": "300 mg", "schedule": {"breakfast": 0.5, "lunch": 0, "dinner": 0, "nighttime": 0}},
        {"name": "Apixaban", "dose": "5 mg", "schedule": {"breakfast": 1, "dinner": 1}},
    ]}
    out = med_scan.parse_candidates(payload)
    assert out[0].times == {"morning": 0.5}
    assert out[1].times == {"morning": 1.0, "evening": 1.0}   # breakfast + dinner, canonical order


def test_parse_candidates_falls_back_to_single_time_of_day():
    payload = {"medications": [
        {"name": "Amlodipine", "dose": "5 mg", "time_of_day": "Morning", "prescriber": "Dr. Lee"},
        {"name": "Atorvastatin", "dose": "20 mg", "time_of_day": "at bedtime"},
        {"name": "Mystery", "dose": "1 tab", "time_of_day": "whenever"},
    ]}
    out = med_scan.parse_candidates(payload)
    assert out[0].times == {"morning": 1.0} and out[0].prescriber == "Dr. Lee"
    assert out[1].times == {"bedtime": 1.0}
    assert out[2].times == {"morning": 1.0}   # unknown -> default, never dropped


def test_parse_qty_handles_fractions():
    assert med_scan.parse_qty(0.5) == 0.5
    assert med_scan.parse_qty("½") == 0.5
    assert med_scan.parse_qty("1/2") == 0.5
    assert med_scan.parse_qty("1 1/2") == 1.5
    assert med_scan.parse_qty("") == 0.0
    assert med_scan.parse_qty("nonsense") == 0.0


def test_normalize_slot_known_and_unknown():
    assert med_scan.normalize_slot("NOON") == "noon"
    assert med_scan.normalize_slot("supper-time") == "evening"
    assert med_scan.normalize_slot("") == "morning"


def test_get_extractor_unconfigured_raises_actionable(monkeypatch):
    monkeypatch.setenv("LLM_ROUTER_URL", "")
    from app.config import get_settings
    get_settings.cache_clear()
    ex = med_scan.get_extractor()
    with pytest.raises(med_scan.ScanUnavailable) as e:
        ex.extract(b"fake-image-bytes")
    assert "LLM_ROUTER_URL" in str(e.value)
