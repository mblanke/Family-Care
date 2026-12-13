import pytest
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import patch
from app.config import get_settings
from app.services import push, auth
from app.models.push import PushSubscription


@contextmanager
def push_on():
    """Enable push for a test (the real keys live in the root .env, not loaded under pytest)."""
    s = get_settings()
    with patch.object(s, "vapid_public_key", "BPpub"), \
         patch.object(s, "vapid_private_key", "x3LIhGvjfClEKVYG2naJkRj1N1iAT1rwz4dCvS3jzLw"):
        yield


def _user(db):
    return auth.create_user(db, username="u", password="p", display_name="U", role="parent")


def _sub(db, user_id, endpoint="https://web.push.apple.com/abc"):
    return push.register(db, user_id=user_id, endpoint=endpoint, p256dh="pk", auth="ak",
                         user_agent="iPad")


def test_register_upserts_by_endpoint(db):
    u = _user(db)
    _sub(db, u.id)
    _sub(db, u.id)  # same endpoint again
    assert db.query(PushSubscription).count() == 1


def test_unregister(db):
    u = _user(db)
    _sub(db, u.id)
    assert push.unregister(db, user_id=u.id, endpoint="https://web.push.apple.com/abc") is True
    assert push.unregister(db, user_id=u.id, endpoint="https://web.push.apple.com/abc") is False


def test_unregister_leaves_other_users_subscription(db):
    u = _user(db)
    other = auth.create_user(db, username="o", password="p", display_name="O", role="parent")
    _sub(db, u.id)
    assert push.unregister(db, user_id=other.id, endpoint="https://web.push.apple.com/abc") is False
    assert db.query(PushSubscription).count() == 1


def test_register_owner_check(db):
    u = _user(db)
    other = auth.create_user(db, username="o", password="p", display_name="O", role="parent")
    _sub(db, u.id)
    # Knowing the endpoint without the browser's keys can't take it over.
    with pytest.raises(push.EndpointTaken):
        push.register(db, user_id=other.id, endpoint="https://web.push.apple.com/abc",
                      p256dh="evil", auth="evil", user_agent="x")
    assert db.query(PushSubscription).one().user_id == u.id
    # Same browser (same keys), e.g. a shared iPad after a user switch: allowed.
    _sub(db, other.id)
    assert db.query(PushSubscription).one().user_id == other.id


def test_register_rejects_ssrf_endpoints(db):
    u = _user(db)
    for bad in ("http://web.push.apple.com/x",       # not https
                "https://localhost:8000/internal",   # internal host
                "https://169.254.169.254/latest",    # link-local metadata
                "https://evil.example.com/x"):        # not a push provider
        try:
            push.register(db, user_id=u.id, endpoint=bad, p256dh="pk", auth="ak", user_agent="x")
            assert False, f"expected rejection for {bad}"
        except push.InvalidEndpoint:
            pass
    assert db.query(PushSubscription).count() == 0  # nothing persisted


def test_broadcast_sends_and_counts(db):
    u = _user(db)
    _sub(db, u.id, "https://web.push.apple.com/a")
    _sub(db, u.id, "https://fcm.googleapis.com/fcm/send/b")
    with push_on(), patch("pywebpush.webpush") as wp:
        sent = push.broadcast(db, payload={"title": "hi", "body": "x"})
    assert sent == 2 and wp.call_count == 2


def test_send_prunes_dead_subscription_on_410(db):
    from pywebpush import WebPushException
    u = _user(db)
    s = _sub(db, u.id)
    err = WebPushException("gone")
    err.response = SimpleNamespace(status_code=410)
    with patch("pywebpush.webpush", side_effect=err):
        ok = push.send_web_push(db, s, {"title": "x", "body": "y"})
    assert ok is False
    assert db.query(PushSubscription).count() == 0  # pruned


def test_send_counts_failure_without_pruning_on_500(db):
    from pywebpush import WebPushException
    u = _user(db)
    s = _sub(db, u.id)
    err = WebPushException("server error")
    err.response = SimpleNamespace(status_code=500)
    with patch("pywebpush.webpush", side_effect=err):
        ok = push.send_web_push(db, s, {"title": "x", "body": "y"})
    assert ok is False
    assert db.query(PushSubscription).count() == 1  # kept
    assert db.query(PushSubscription).first().failure_count == 1


def test_deactivated_user_gets_no_push(db):
    u = _user(db)
    _sub(db, u.id)
    assert len(push.subscriptions_for(db, roles=("parent",))) == 1
    u.is_active = False; db.commit()
    assert push.subscriptions_for(db, roles=("parent",)) == []
    assert push.subscriptions_for(db) == []
