import calendar
from datetime import date
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.bill import Bill


def list_bills(db: Session) -> list[Bill]:
    return list(db.scalars(select(Bill).order_by(Bill.name)))


def create(db: Session, *, name, cadence="monthly", due_day_start, holder=None,
           month=None, due_day_end=None, active=True) -> Bill:
    b = Bill(name=name, cadence=cadence, due_day_start=due_day_start, holder=holder,
             month=month, due_day_end=due_day_end, active=active)
    db.add(b); db.commit(); db.refresh(b)
    return b


def update(db: Session, bill_id: int, **fields) -> Bill | None:
    b = db.get(Bill, bill_id)
    if b is None:
        return None
    for k, v in fields.items():
        setattr(b, k, v)
    db.commit(); db.refresh(b)
    return b


def delete(db: Session, bill_id: int) -> bool:
    b = db.get(Bill, bill_id)
    if b is None:
        return False
    db.delete(b); db.commit()
    return True


def _clamp(year: int, month: int, day: int) -> date:
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))


def next_due(bill: Bill, today: date) -> date:
    if bill.cadence == "annual":
        m = bill.month or 1
        cand = _clamp(today.year, m, bill.due_day_start)
        return cand if cand >= today else _clamp(today.year + 1, m, bill.due_day_start)
    cand = _clamp(today.year, today.month, bill.due_day_start)
    if cand >= today:
        return cand
    ny, nm = (today.year + 1, 1) if today.month == 12 else (today.year, today.month + 1)
    return _clamp(ny, nm, bill.due_day_start)


_SUFFIX = lambda d: "th" if 11 <= d % 100 <= 13 else {1: "st", 2: "nd", 3: "rd"}.get(d % 10, "th")


def day_label(bill: Bill) -> str:
    s = f"{bill.due_day_start}{_SUFFIX(bill.due_day_start)}"
    if bill.due_day_end:
        return f"{s}–{bill.due_day_end}{_SUFFIX(bill.due_day_end)}"
    return s


def is_paid(bill: Bill, today: date) -> bool:
    """True when the bill has been checked off for its current (upcoming) due cycle."""
    return bill.paid_through is not None and bill.paid_through >= next_due(bill, today)


def set_paid(db: Session, bill_id: int, paid: bool, *, today: date) -> Bill | None:
    b = db.get(Bill, bill_id)
    if b is None:
        return None
    b.paid_through = next_due(b, today) if paid else None
    db.commit(); db.refresh(b)
    return b


def due_soon(db: Session, *, today: date, within_days: int = 7) -> list[dict]:
    out = []
    for b in list_bills(db):
        if not b.active or is_paid(b, today):
            continue
        nd = next_due(b, today)
        if 0 <= (nd - today).days <= within_days:
            out.append({"id": b.id, "name": b.name, "holder": b.holder,
                        "next_due": nd, "day_label": day_label(b)})
    out.sort(key=lambda d: d["next_due"])
    return out
