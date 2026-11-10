"""In-process scheduler that runs the care brain on an interval and pushes reminders.

Lives in the FastAPI process (started from the app lifespan). The api container runs a
single uvicorn worker, so there's exactly one scheduler and no duplicate firing; the
nudge_sends ledger makes ticks idempotent regardless. When push is disabled or the tick
interval is 0, the scheduler simply doesn't start — the on-screen feed still works."""
import logging

from apscheduler.schedulers.background import BackgroundScheduler

from app.clock import local_now
from app.config import get_settings
from app.db import SessionLocal
from app.services import care_dispatch

log = logging.getLogger("familyhub.scheduler")
_scheduler: BackgroundScheduler | None = None


def _tick() -> None:
    db = SessionLocal()
    try:
        now = local_now()
        summary = care_dispatch.dispatch(db, now=now, today=now.date())
        if summary["new"]:
            log.info("care tick: %s", summary)
    except Exception:  # never let a bad tick kill the scheduler thread
        log.exception("care tick failed")
    finally:
        db.close()


def start() -> None:
    global _scheduler
    if _scheduler is not None:
        return
    s = get_settings()
    if not s.push_enabled or s.care_tick_minutes <= 0:
        log.info("care scheduler off (push_enabled=%s, tick=%s min)",
                 s.push_enabled, s.care_tick_minutes)
        return
    _scheduler = BackgroundScheduler(daemon=True)
    _scheduler.add_job(_tick, "interval", minutes=s.care_tick_minutes, id="care_tick",
                       coalesce=True, max_instances=1)
    _scheduler.start()
    log.info("care scheduler started: every %s min", s.care_tick_minutes)


def stop() -> None:
    global _scheduler
    if _scheduler is not None:
        _scheduler.shutdown(wait=False)
        _scheduler = None
