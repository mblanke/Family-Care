from datetime import date
from app.services import bills


def test_next_due_monthly_this_then_next_month(db):
    b = bills.create(db, name="Mastercard", cadence="monthly", due_day_start=3)
    assert bills.next_due(b, date(2026, 6, 1)) == date(2026, 6, 3)    # later this month
    assert bills.next_due(b, date(2026, 6, 4)) == date(2026, 7, 3)    # already passed -> next month


def test_next_due_monthly_day_clamped_to_month_length(db):
    b = bills.create(db, name="X", cadence="monthly", due_day_start=31)
    assert bills.next_due(b, date(2026, 2, 1)) == date(2026, 2, 28)   # Feb clamps to 28


def test_next_due_annual_rolls_year(db):
    b = bills.create(db, name="CAA", cadence="annual", month=10, due_day_start=1)
    assert bills.next_due(b, date(2026, 6, 1)) == date(2026, 10, 1)
    assert bills.next_due(b, date(2026, 11, 1)) == date(2027, 10, 1)


def test_day_label_range_vs_single(db):
    single = bills.create(db, name="Bell", cadence="monthly", due_day_start=16)
    rng = bills.create(db, name="Enbridge", cadence="monthly", due_day_start=15, due_day_end=19)
    assert bills.day_label(single) == "16th"
    assert bills.day_label(rng) == "15th–19th"


def test_due_soon_window(db):
    bills.create(db, name="Soon", cadence="monthly", due_day_start=date(2026, 6, 26).day)
    bills.create(db, name="Later", cadence="monthly", due_day_start=20)  # far in a 7-day window from the 22nd
    due = bills.due_soon(db, today=date(2026, 6, 22), within_days=7)
    names = [d["name"] for d in due]
    assert "Soon" in names and "Later" not in names


def test_due_soon_excludes_inactive(db):
    bills.create(db, name="ActiveSoon", cadence="monthly", due_day_start=26)
    bills.create(db, name="InactiveSoon", cadence="monthly", due_day_start=26, active=False)
    due = bills.due_soon(db, today=date(2026, 6, 22), within_days=7)
    names = [d["name"] for d in due]
    assert "ActiveSoon" in names
    assert "InactiveSoon" not in names


def test_set_paid_marks_current_cycle_and_resets_next(db):
    b = bills.create(db, name="Hydro", cadence="monthly", due_day_start=20)
    today = date(2026, 6, 1)
    assert bills.is_paid(b, today) is False
    bills.set_paid(db, b.id, True, today=today)
    assert bills.is_paid(b, today) is True               # June 20 cycle is paid
    assert bills.is_paid(b, date(2026, 6, 21)) is False  # next cycle (July) is unpaid again
    bills.set_paid(db, b.id, False, today=today)          # unmark
    assert bills.is_paid(b, today) is False


def test_due_soon_excludes_paid(db):
    b = bills.create(db, name="Soon", cadence="monthly", due_day_start=26)
    today = date(2026, 6, 22)
    assert any(d["name"] == "Soon" for d in bills.due_soon(db, today=today, within_days=7))
    bills.set_paid(db, b.id, True, today=today)
    assert not any(d["name"] == "Soon" for d in bills.due_soon(db, today=today, within_days=7))


def test_due_soon_window_boundary_inclusive(db):
    # next_due for due_day_start=8 from today=2026-06-01 is 2026-06-08, delta=7 (within_days)
    bills.create(db, name="OnBoundary", cadence="monthly", due_day_start=8)
    # next_due for due_day_start=9 from today=2026-06-01 is 2026-06-09, delta=8 (beyond window)
    bills.create(db, name="BeyondBoundary", cadence="monthly", due_day_start=9)
    due = bills.due_soon(db, today=date(2026, 6, 1), within_days=7)
    names = [d["name"] for d in due]
    assert "OnBoundary" in names
    assert "BeyondBoundary" not in names
