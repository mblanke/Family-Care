import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from app import scheduler
from app.body_limit import BodyLimit
from app.config import get_settings, require_secure_secrets
from app.routers import auth, people, appointments, todos, grocery, birthdays, today, accounts, medications, bp, bp_export, contacts, med_scan, notes, bills, med_pickups, med_admin, care, push, voice, app_config, checkin, photos, weather, hospital, wounds, wound_export


@asynccontextmanager
async def lifespan(_: FastAPI):
    require_secure_secrets(get_settings())
    # Start the in-process care-brain scheduler (no-op when push is unconfigured).
    scheduler.start()
    try:
        yield
    finally:
        scheduler.stop()


app = FastAPI(title="family-hub", lifespan=lifespan)
app.add_middleware(BodyLimit)
app.include_router(auth.router)
app.include_router(people.router)
app.include_router(appointments.router)
app.include_router(todos.router)
app.include_router(grocery.router)
app.include_router(birthdays.router)
app.include_router(today.router)
app.include_router(accounts.router)
app.include_router(medications.router)
app.include_router(bp.router)
app.include_router(bp_export.router)
app.include_router(contacts.router)
app.include_router(med_scan.router)
app.include_router(notes.router)
app.include_router(bills.router)
app.include_router(med_pickups.router)
app.include_router(med_admin.router)
app.include_router(care.router)
app.include_router(push.router)
app.include_router(voice.router)
app.include_router(app_config.router)
app.include_router(checkin.router)
app.include_router(photos.router)
app.include_router(weather.router)
app.include_router(hospital.router)
app.include_router(wounds.router)
app.include_router(wound_export.router)

@app.get("/healthz")
def healthz():
    return {"status": "ok"}

_STATIC = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "static"))
if os.path.isdir(_STATIC):
    app.mount("/assets", StaticFiles(directory=os.path.join(_STATIC, "assets")), name="assets")

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        # Serve real root-level build files (sw.js, registerSW.js, manifest.webmanifest,
        # icons, …) when they exist — the service worker MUST be returned as JS at root or
        # push/PWA install silently break. Fall back to index.html for client-side routes.
        candidate = os.path.abspath(os.path.join(_STATIC, full_path))
        if full_path and candidate.startswith(_STATIC + os.sep) and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(_STATIC, "index.html"))
