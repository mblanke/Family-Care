from datetime import datetime
from unittest.mock import patch
from app.services import care_dispatch, medications as meds, auth, people
from app.models.push import NudgeSend
from tests.test_push_service import push_on

NOW = datetime(2026, 6, 26, 19, 30)


def _due_med(db):
    u = auth.create_user(db, username="a", password="p", display_name="A", role="admin")
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    meds.add_med(db, person_id=p.id, name="Amlodipine", dose="10 mg", slot="morning",
                 recorded_by=u.id, times={"morning": 1.0})
    return u, p


def test_dispatch_records_and_dedupes(db):
    _due_med(db)
    # No subscriptions, so broadcast delivers 0 — but the nudge is still recorded once.
    first = care_dispatch.dispatch(db, now=NOW, today=NOW.date())
    assert first["new"] >= 1
    assert db.query(NudgeSend).count() == first["new"]

    second = care_dispatch.dispatch(db, now=NOW, today=NOW.date())
    assert second["new"] == 0                       # nothing re-fires
    assert db.query(NudgeSend).count() == first["new"]


def test_dispatch_delivers_to_a_subscription(db):
    from app.services import push
    u, _ = _due_med(db)
    push.register(db, user_id=u.id, endpoint="https://web.push.apple.com/a", p256dh="pk", auth="ak",
                  user_agent="iPad")
    with push_on(), patch("pywebpush.webpush") as wp:
        result = care_dispatch.dispatch(db, now=NOW, today=NOW.date())
    assert result["deliveries"] >= 1
    assert wp.called
