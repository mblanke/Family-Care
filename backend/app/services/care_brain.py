"""The care brain: turn the current state of the board into a prioritized list of nudges.

This is the heart of "proactive" — every other piece (the on-screen feed, the push
dispatcher, the scheduler) just renders or delivers what this produces. It is PURE: it reads
the DB and returns Nudge objects, sending nothing. That keeps it trivially testable and means
the same logic feeds both the screen (degraded mode) and push.

It reuses the existing read services rather than re-querying:
  today/appointments  -> rides needed tomorrow
  bp.status_for/...    -> a reading out of the doctor's range, or none logged in a while
  bills.due_soon       -> a bill coming due
  med_pickups.due_soon -> a refill to pick up
  med_admin            -> a pillbox slot still untaken past its time
  notes.count_recent   -> unread notes
"""
from dataclasses import dataclass, asdict
from datetime import date, datetime, time, timedelta

from sqlalchemy.orm import Session

from app.models.medication import SLOT_LABELS
from app.services import appointments, bills, bp, checkin, hospital, med_admin, med_pickups, notes, people

# ───────────────────────────── policy knobs ──────────────────────────────────
# This block encodes how THIS family actually runs — the one place domain knowledge lives.
# A slot only becomes a "you haven't taken these yet" nudge once the local clock passes its
# ready hour (no point nagging about bedtime pills at 9am). Tune to the parents' real routine.
SLOT_READY_HOUR = {"morning": 9, "noon": 12, "evening": 18, "bedtime": 21}

# Lower number = surfaced higher / pushed first. Ties break by the order produced below.
PRIORITY = {
    "checkin_missing": 0,  # no sign of life on the board — the one nudge aimed at the kids
    "in_hospital": 1,      # someone is admitted — keep it at the top of the board
    "questions_open": 2,   # unanswered questions for hospital / care staff
    "meds_due": 1,
    "ride_tomorrow": 1,
    "bp_out_of_range": 2,
    "pickup_due": 3,
    "bill_due": 4,
    "bp_stale": 4,
    "note_unack": 5,
}
DEFAULT_PRIORITY = 5
# ──────────────────────────────────────────────────────────────────────────────


@dataclass
class Nudge:
    key: str  # stable dedupe key: the push dispatcher sends each key at most once
    kind: str
    title: str
    body: str
    priority: int
    person_id: int | None = None
    deep_link: str | None = None

    def to_dict(self) -> dict:
        return asdict(self)


def _p(kind: str) -> int:
    return PRIORITY.get(kind, DEFAULT_PRIORITY)


def _clock(dt: datetime) -> str:
    """'3:05 PM' — portable (no %-I, which breaks on Windows)."""
    h = dt.hour % 12 or 12
    return f"{h}:{dt.minute:02d} {'AM' if dt.hour < 12 else 'PM'}"


def _md(d: date) -> str:
    """'Jun 5' — portable (no %-d)."""
    return f"{d:%b} {d.day}"


def evaluate(
    db: Session, *, now: datetime, today: date, bp_stale_days: int = 3,
    checkin_cutoff_hour: int = 12,
) -> list[Nudge]:
    """Return today's nudges, most urgent first. `now`/`today` are family-local (see app.clock)."""
    out: list[Nudge] = []
    ppl = [p for p in people.list_people(db) if p.is_active]

    # 0. Wellness: no sign of life on the board past the cutoff hour. Any activity
    #    (check-in tap, pillbox mark, BP log) suppresses it. 0 disables the check.
    if checkin_cutoff_hour and now.hour >= checkin_cutoff_hour and not checkin.any_activity(db, on=today):
        out.append(Nudge(
            key=f"checkin:{today.isoformat()}",
            kind="checkin_missing",
            title="No sign of activity today",
            body="Nobody has used the board yet today — maybe give them a ring.",
            priority=_p("checkin_missing"),
            deep_link="/?tab=today",
        ))

    # 0b. Hospital: who is admitted, and questions still to ask staff. Facts only.
    names = {p.id: p.name for p in ppl}
    for s in hospital.current_stays(db):
        if s.person_id not in names:
            continue
        where = ", ".join(x for x in (s.hospital, s.ward, f"room {s.room}" if s.room else None) if x)
        out.append(Nudge(
            key=f"stay:{s.id}",
            kind="in_hospital",
            title=f"{names[s.person_id]} is in hospital",
            body=f"{where} — day {hospital.days_in(s, today)}.",
            priority=_p("in_hospital"),
            person_id=s.person_id,
            deep_link="/?tab=notes",
        ))
    for p in ppl:
        open_q = notes.open_items(db, p.id, kind="question")
        q = len(open_q)
        if q:
            out.append(Nudge(
                # Keyed on the newest open question: the dispatcher pushes once when a question
                # is added, not every day while one stays open.
                key=f"questions:{p.id}:{max(x['id'] for x in open_q)}",
                kind="questions_open",
                title=f"{p.name}: {q} question{'s' if q != 1 else ''} to ask",
                body=f"{q} unanswered question{'s' if q != 1 else ''} for {p.name}'s care staff.",
                priority=_p("questions_open"),
                person_id=p.id,
                deep_link="/?tab=notes",
            ))

    # 1. Pills still untaken past their time of day, per person/slot.
    for p in ppl:
        taken = med_admin.taken_slots(db, person_id=p.id, on=today)
        for slot in med_admin.due_slots(db, person_id=p.id):
            if slot in taken:
                continue
            if now.hour < SLOT_READY_HOUR.get(slot, 0):
                continue  # not time yet
            label = SLOT_LABELS.get(slot, slot)
            out.append(Nudge(
                key=f"meds:{p.id}:{slot}:{today.isoformat()}",
                kind="meds_due",
                title=f"{p.name}: {label} pills",
                body=f"{p.name} hasn't checked off {label.lower()} medications yet.",
                priority=_p("meds_due"),
                person_id=p.id,
                deep_link="/?tab=meds",
            ))

    # 2. A ride needed tomorrow (so the driver has notice the evening before).
    tmrw = today + timedelta(days=1)
    day_start = datetime.combine(tmrw, time.min)
    day_end = datetime.combine(tmrw, time.max)
    for o in appointments.list_between(db, day_start, day_end):
        if not o.needs_ride:
            continue
        out.append(Nudge(
            key=f"ride:{o.appointment_id}:{tmrw.isoformat()}",
            kind="ride_tomorrow",
            title="Ride needed tomorrow",
            body=f"{o.title} at {_clock(o.start)} tomorrow needs a ride.",
            priority=_p("ride_tomorrow"),
            person_id=o.person_id,
            deep_link="/?tab=schedule",
        ))

    # 3. Blood pressure: latest reading out of the doctor's range, or none logged in a while.
    #    Only when a doctor target exists — that's the signal that someone is watching the numbers.
    for p in ppl:
        target = bp.get_target(db, p.id)
        if target is None:
            continue
        readings = bp.list_readings(db, p.id)
        if not readings:
            continue
        latest = readings[0]
        status = bp.status_for(latest, target)
        if status and (status["systolic"] != "within" or status["diastolic"] != "within"):
            out.append(Nudge(
                key=f"bp_range:{p.id}:{latest.id}",
                kind="bp_out_of_range",
                title=f"{p.name}: blood pressure to review",
                body=(f"{p.name}'s last reading {latest.systolic}/{latest.diastolic} is "
                      f"outside the range the doctor set ({target.doctor_label})."),
                priority=_p("bp_out_of_range"),
                person_id=p.id,
                deep_link="/?tab=bp",
            ))
        stale_cut = now - timedelta(days=bp_stale_days)
        if latest.taken_at < stale_cut:
            out.append(Nudge(
                key=f"bp_stale:{p.id}:{today.isoformat()}",
                kind="bp_stale",
                title=f"{p.name}: log a blood pressure",
                body=f"No blood-pressure reading for {p.name} in {bp_stale_days}+ days.",
                priority=_p("bp_stale"),
                person_id=p.id,
                deep_link="/?tab=bp",
            ))

    # 4. Bills coming due.
    for b in bills.due_soon(db, today=today, within_days=7):
        out.append(Nudge(
            key=f"bill:{b['id']}:{b['next_due'].isoformat()}",
            kind="bill_due",
            title=f"Bill due: {b['name']}",
            body=f"{b['name']} ({b['day_label']}) is due {_md(b['next_due'])}.",
            priority=_p("bill_due"),
            deep_link="/?tab=bills",
        ))

    # 5. Medication pickups coming due.
    for m in med_pickups.due_soon(db, today=today, within_days=3):
        out.append(Nudge(
            key=f"pickup:{m['person_id']}:{m['next_pickup'].isoformat()}",
            kind="pickup_due",
            title=f"Med pickup: {m['person_name']}",
            body=f"{m['person_name']}'s medications are ready to pick up {_md(m['next_pickup'])}.",
            priority=_p("pickup_due"),
            person_id=m["person_id"],
            deep_link="/?tab=meds",
        ))

    # 6. Unread notes from the last day.
    n = notes.count_recent(db, since=now - timedelta(days=1))
    if n:
        out.append(Nudge(
            key=f"notes:{today.isoformat()}",
            kind="note_unack",
            title="New notes",
            body=f"{n} new note{'s' if n != 1 else ''} on the board.",
            priority=_p("note_unack"),
            deep_link="/?tab=notes",
        ))

    out.sort(key=lambda x: x.priority)
    return out
