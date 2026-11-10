from datetime import date, datetime, timedelta
from app.services import voice_intent, bp, med_admin, todos, grocery, auth, people

TODAY = date(2026, 6, 26)


class Fake:
    """Stand-in for the LLM: returns a canned classification regardless of transcript."""
    def __init__(self, payload):
        self.payload = payload

    def classify(self, transcript):
        return self.payload


def _setup(db):
    u = auth.create_user(db, username="a", password="p", display_name="A", role="admin")
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    return u, p


def _patch(monkeypatch, payload):
    monkeypatch.setattr(voice_intent, "get_interpreter", lambda: Fake(payload))


def test_read_day_needs_no_confirmation(db, monkeypatch):
    _setup(db)
    _patch(monkeypatch, {"action": "read_day", "confidence": 0.9})
    intent = voice_intent.interpret(db, "read me my day")
    assert intent.action == "read_day" and intent.needs_confirmation is False


def test_log_bp_builds_confirmable_intent_then_executes(db, monkeypatch):
    u, p = _setup(db)
    _patch(monkeypatch, {"action": "log_bp", "person": "dad", "systolic": 130, "diastolic": 80})
    intent = voice_intent.interpret(db, "log my blood pressure 130 over 80")
    assert intent.action == "log_bp" and intent.needs_confirmation is True
    assert intent.params["person_id"] == p.id and "130 over 80" in intent.speak
    res = voice_intent.execute_intent(db, intent, user=u, today=TODAY)
    assert res["ok"] and bp.list_readings(db, p.id)[0].systolic == 130


def test_implausible_bp_becomes_unknown(db, monkeypatch):
    _setup(db)
    _patch(monkeypatch, {"action": "log_bp", "person": "dad", "systolic": None, "diastolic": 80})
    assert voice_intent.interpret(db, "log my blood pressure").action == "unknown"


def test_mark_meds_taken_executes(db, monkeypatch):
    u, p = _setup(db)
    _patch(monkeypatch, {"action": "mark_meds_taken", "person": "dad", "slot": "breakfast"})
    intent = voice_intent.interpret(db, "I took my morning pills")
    assert intent.params["slot"] == "morning"  # normalized
    voice_intent.execute_intent(db, intent, user=u, today=TODAY)
    assert med_admin.taken_slots(db, person_id=p.id, on=TODAY) == {"morning"}


def test_add_grocery_executes(db, monkeypatch):
    u, _ = _setup(db)
    _patch(monkeypatch, {"action": "add_grocery", "text": "milk", "store": "costco"})
    intent = voice_intent.interpret(db, "add milk to costco list")
    voice_intent.execute_intent(db, intent, user=u, today=TODAY)
    assert [g.name for g in grocery.list_items(db)] == ["milk"]


def test_add_todo_executes(db, monkeypatch):
    u, _ = _setup(db)
    _patch(monkeypatch, {"action": "add_todo", "text": "call the pharmacy"})
    intent = voice_intent.interpret(db, "remind me to call the pharmacy")
    voice_intent.execute_intent(db, intent, user=u, today=TODAY)
    assert [t.text for t in todos.list_todos(db)] == ["call the pharmacy"]


def test_default_person_used_when_unspecified(db, monkeypatch):
    u, p = _setup(db)
    _patch(monkeypatch, {"action": "mark_meds_taken", "person": None, "slot": "evening"})
    intent = voice_intent.interpret(db, "I took my evening pills", default_person_id=p.id)
    assert intent.params["person_id"] == p.id


def test_read_day_summary_reflects_real_data(db, monkeypatch):
    from app.services import appointments
    u, p = _setup(db)
    appointments.create(db, title="Cardiology", start=datetime.combine(TODAY, datetime.min.time()) + timedelta(hours=14), created_by=u.id)
    _patch(monkeypatch, {"action": "read_day"})
    intent = voice_intent.interpret(db, "what's today")
    res = voice_intent.execute_intent(db, intent, user=u, today=TODAY)
    assert "Cardiology" in res["speak"] and "1 appointment" in res["speak"]
