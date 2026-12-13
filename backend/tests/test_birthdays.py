from datetime import date
from app.services import birthdays


def test_upcoming_within_window_and_days_until(db):
    birthdays.add(db, name="Mom", month=6, day=25, year=1941)
    birthdays.add(db, name="Cousin", month=12, day=1)
    up = birthdays.upcoming(db, today=date(2026, 6, 22), within_days=30)
    assert [u.name for u in up] == ["Mom"]
    assert up[0].days_until == 3
    assert up[0].turning == 85


def test_upcoming_wraps_year_boundary(db):
    birthdays.add(db, name="NewYear", month=1, day=2)
    up = birthdays.upcoming(db, today=date(2026, 12, 28), within_days=10)
    assert up and up[0].days_until == 5


def test_bad_stored_row_is_skipped(db):
    from app.models.birthday import Birthday
    db.add(Birthday(name="Bad", month=13, day=40)); db.commit()
    birthdays.add(db, name="Mom", month=6, day=25)
    assert [u.name for u in birthdays.upcoming(db, today=date(2026, 6, 22))] == ["Mom"]


def test_schema_rejects_impossible_dates():
    import pytest
    from pydantic import ValidationError
    from app.schemas.birthday import BirthdayIn
    for m, d in [(13, 1), (4, 31), (0, 5)]:
        with pytest.raises(ValidationError):
            BirthdayIn(name="x", month=m, day=d)
    BirthdayIn(name="Leap", month=2, day=29)
