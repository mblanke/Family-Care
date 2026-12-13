"""Voice → intent → action.

Turns a spoken transcript into a structured Intent that maps onto the EXISTING service-layer
writes (bp.log_reading, todos.add, grocery.add, notes.create, med_admin.mark_slot_taken) plus a
read-only "read me my day". Mirrors med_scan.LlmRouterExtractor: deterministic (temperature=0)
classification, JSON isolated from the model's message, a get_interpreter() seam for tests.

Safety rails:
- The LLM only CLASSIFIES. It never sees or invents the schedule/BP history — "read me my day"
  is answered server-side from real data in execute_intent.
- Every write Intent has needs_confirmation=True; the caller must confirm before /execute runs.
- BP digits are taken verbatim; implausible/absent numbers => the intent won't execute.
"""
import json
from dataclasses import dataclass, field, asdict
from datetime import date
from typing import Protocol

import httpx

from app.config import get_settings
from app.models.medication import MED_SLOTS
from app.services import med_scan  # reuse normalize_slot + the JSON-isolation helper

VOICE_ACTIONS = (
    "read_day", "log_bp", "mark_meds_taken", "add_todo", "add_grocery", "add_note", "unknown",
)
WRITE_ACTIONS = {"log_bp", "mark_meds_taken", "add_todo", "add_grocery", "add_note"}


class VoiceUnavailable(Exception):
    pass


@dataclass
class Intent:
    action: str
    params: dict = field(default_factory=dict)
    confidence: float = 0.0
    needs_confirmation: bool = False
    speak: str = ""  # plain-language confirmation/preview, built server-side

    def to_dict(self) -> dict:
        return asdict(self)


_PROMPT = (
    "You convert a short spoken command from an elderly user of a family-care app into JSON. "
    "Output ONLY this JSON object: "
    '{"action": one of '
    '["read_day","log_bp","mark_meds_taken","add_todo","add_grocery","add_note","unknown"], '
    '"person": "dad"|"mom"|null, "systolic": number|null, "diastolic": number|null, '
    '"pulse": number|null, "slot": "morning"|"noon"|"evening"|"bedtime"|null, '
    '"text": string|null, "store": "costco"|"grocery"|"either"|null, "body": string|null, '
    '"confidence": number between 0 and 1}. '
    "Rules: copy any numbers EXACTLY as spoken — never guess or round a blood-pressure value. "
    "'read me my day' / 'what's today' -> read_day. "
    "'I took my morning/lunch/dinner/night pills' -> mark_meds_taken with the matching slot. "
    "'log/my blood pressure is 130 over 80' -> log_bp (systolic=130, diastolic=80). "
    "'add milk to the grocery list' -> add_grocery (text/name=milk). "
    "'remind me to / add a to-do' -> add_todo. 'make a note that ...' -> add_note. "
    "If you are not sure, use action 'unknown'."
)


class IntentInterpreter(Protocol):
    def classify(self, transcript: str) -> dict: ...


class LlmRouterInterpreter:
    """Text classification via the same OpenAI-compatible router med-scan uses."""

    def classify(self, transcript: str) -> dict:
        s = get_settings()
        if not s.llm_router_url:
            raise VoiceUnavailable("Voice is not configured. Set LLM_ROUTER_URL in .env.")
        try:
            r = httpx.post(
                s.llm_router_url,
                headers={"Authorization": f"Bearer {s.llm_router_token}"},
                json={
                    "model": s.llm_router_model,
                    "max_tokens": 400,
                    "temperature": 0,
                    "messages": [
                        {"role": "system", "content": _PROMPT},
                        {"role": "user", "content": transcript},
                    ],
                },
                timeout=30.0,
            )
            r.raise_for_status()
            content = r.json()["choices"][0]["message"]["content"]
            return med_scan._json_from_content(content)
        except (httpx.HTTPError, json.JSONDecodeError, KeyError, IndexError) as e:
            raise VoiceUnavailable(f"Could not understand the command via llm-router: {e}.")


def get_interpreter() -> IntentInterpreter:
    return LlmRouterInterpreter()


def _resolve_person(db, who: str | None, *, default_person_id: int | None):
    from app.services import people
    if who:
        p = people.get_person_by_slug(db, who.strip().lower())
        if p:
            return p
        for p in people.list_people(db):
            if who.strip().lower() in p.name.lower():
                return p
    if default_person_id is not None:
        return people.get_person(db, default_person_id)
    return None


def _plausible_bp(sys_, dia) -> bool:
    return isinstance(sys_, (int, float)) and isinstance(dia, (int, float)) \
        and 60 <= sys_ <= 260 and 30 <= dia <= 160 and sys_ > dia


def interpret(db, transcript: str, *, default_person_id: int | None = None) -> Intent:
    """Classify a transcript into an Intent, resolving the person and building the spoken
    confirmation server-side. Raises VoiceUnavailable if the router is unreachable."""
    raw = get_interpreter().classify(transcript)
    action = raw.get("action") if raw.get("action") in VOICE_ACTIONS else "unknown"
    confidence = float(raw.get("confidence") or 0.0)
    person = _resolve_person(db, raw.get("person"), default_person_id=default_person_id)
    pname = person.name if person else None

    if action == "read_day":
        return Intent(action="read_day", confidence=confidence, needs_confirmation=False,
                      speak="Reading your day.")

    if action == "log_bp":
        sys_, dia, pulse = raw.get("systolic"), raw.get("diastolic"), raw.get("pulse")
        if not _plausible_bp(sys_, dia) or person is None:
            return Intent(action="unknown", confidence=confidence, needs_confirmation=False,
                          speak="I didn't catch a clear blood-pressure reading. Please try again.")
        return Intent(
            action="log_bp",
            params={"person_id": person.id, "systolic": int(sys_), "diastolic": int(dia),
                    "pulse": int(pulse) if pulse else None},
            confidence=confidence, needs_confirmation=True,
            speak=f"Log blood pressure {int(sys_)} over {int(dia)} for {pname}?",
        )

    if action == "mark_meds_taken":
        slot = med_scan.normalize_slot(raw.get("slot") or "")
        if person is None:
            return Intent(action="unknown", confidence=confidence, needs_confirmation=False,
                          speak="Who took their pills? Please try again.")
        label = {"morning": "breakfast", "noon": "lunch", "evening": "dinner",
                 "bedtime": "nighttime"}.get(slot, slot)
        return Intent(action="mark_meds_taken", params={"person_id": person.id, "slot": slot},
                      confidence=confidence, needs_confirmation=True,
                      speak=f"Mark {pname}'s {label} pills as taken?")

    if action == "add_todo":
        text = (raw.get("text") or "").strip()
        if not text:
            return Intent(action="unknown", needs_confirmation=False,
                          speak="What should I add to the to-do list?")
        return Intent(action="add_todo", params={"text": text}, confidence=confidence,
                      needs_confirmation=True, speak=f"Add to-do: {text}?")

    if action == "add_grocery":
        name = (raw.get("text") or raw.get("body") or "").strip()
        store = raw.get("store") if raw.get("store") in ("costco", "grocery", "either") else "either"
        if not name:
            return Intent(action="unknown", needs_confirmation=False,
                          speak="What should I add to the grocery list?")
        return Intent(action="add_grocery", params={"name": name, "store": store},
                      confidence=confidence, needs_confirmation=True,
                      speak=f"Add {name} to the grocery list?")

    if action == "add_note":
        body = (raw.get("body") or raw.get("text") or "").strip()
        if not body or person is None:
            return Intent(action="unknown", needs_confirmation=False,
                          speak="What note should I add, and about whom?")
        return Intent(action="add_note", params={"person_id": person.id, "body": body},
                      confidence=confidence, needs_confirmation=True,
                      speak=f"Add a note about {pname}: {body}?")

    return Intent(action="unknown", confidence=confidence, needs_confirmation=False,
                  speak="Sorry, I didn't catch that. You can say things like "
                        "'read me my day' or 'log my blood pressure 130 over 80'.")


def _read_day(db, *, today: date) -> str:
    """Build a spoken summary from REAL data (never the LLM)."""
    from app.services import today as today_svc
    from datetime import datetime, time
    now = datetime.combine(today, time(9, 0))
    roll = today_svc.today_rollup(db, today=today)
    rem = today_svc.today_reminders(db, now=now, today=today)
    parts: list[str] = []
    appts = roll["appointments"]
    if appts:
        first = appts[0]
        h = first.start.hour % 12 or 12
        ampm = "AM" if first.start.hour < 12 else "PM"
        parts.append(
            f"You have {len(appts)} appointment{'s' if len(appts) != 1 else ''} today. "
            f"First: {first.title} at {h}:{first.start.minute:02d} {ampm}."
        )
    else:
        parts.append("Nothing is scheduled today.")
    rides = roll["rides_today"]
    if rides:
        parts.append(f"{len(rides)} need{'s' if len(rides) == 1 else ''} a ride.")
    todos_open = roll["open_todos"]
    if todos_open:
        parts.append(f"{len(todos_open)} to-do{'s' if len(todos_open) != 1 else ''} open.")
    if rem["bills_due"]:
        parts.append(f"{len(rem['bills_due'])} bill{'s' if len(rem['bills_due']) != 1 else ''} due soon.")
    if rem["med_pickups_due"]:
        parts.append("A medication pickup is coming up.")
    return " ".join(parts)


def execute_intent(db, intent: Intent, *, user, today: date) -> dict:
    """Perform a confirmed intent against the existing services. Returns {ok, speak}."""
    from app.services import bp, todos, grocery, notes as notes_svc, med_admin, people

    a = intent.action
    p = intent.params

    # The body comes straight from the client: re-check what /interpret would have enforced.
    if a in ("log_bp", "mark_meds_taken", "add_note"):
        pid = p.get("person_id")
        if not isinstance(pid, int) or people.get_person(db, pid) is None:
            return {"ok": False, "speak": "I couldn't tell who that's for."}
        # No per-parent check: the parents help each other, as the person picker allows.
    if a == "log_bp" and not _plausible_bp(p.get("systolic"), p.get("diastolic")):
        return {"ok": False, "speak": "That reading doesn't look right."}
    if a == "mark_meds_taken" and p.get("slot") not in MED_SLOTS:
        return {"ok": False, "speak": "I couldn't tell which pills."}

    if a == "read_day":
        return {"ok": True, "speak": _read_day(db, today=today)}

    if a == "log_bp":
        bp.log_reading(db, person_id=p["person_id"], systolic=p["systolic"],
                       diastolic=p["diastolic"], pulse=p.get("pulse"), recorded_by=user.id)
        person = people.get_person(db, p["person_id"])
        return {"ok": True,
                "speak": f"Logged {p['systolic']} over {p['diastolic']} for {person.name}."}

    if a == "mark_meds_taken":
        med_admin.mark_slot_taken(db, person_id=p["person_id"], slot=p["slot"], on=today,
                                  recorded_by=user.id, source="voice")
        person = people.get_person(db, p["person_id"])
        return {"ok": True, "speak": f"Marked {person.name}'s pills as taken."}

    if a == "add_todo":
        todos.add(db, text=p["text"], created_by=user.id)
        return {"ok": True, "speak": f"Added to-do: {p['text']}."}

    if a == "add_grocery":
        grocery.add(db, name=p["name"], store=p.get("store", "either"), created_by=user.id)
        return {"ok": True, "speak": f"Added {p['name']} to the grocery list."}

    if a == "add_note":
        try:
            notes_svc.create(db, person_id=p["person_id"], author_id=user.id, body=p["body"])
        except notes_svc.NoteError as e:
            return {"ok": False, "speak": str(e)}
        return {"ok": True, "speak": "Note added."}

    return {"ok": False, "speak": "Nothing to do."}
