import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from app import scheduler
from app.routers import auth, people, appointments, todos, grocery, birthdays, today, accounts, medications, bp, bp_export, contacts, med_scan, notes, bills, med_pickups, med_admin, care, push, voice


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Start the in-process care-brain scheduler (no-op when push is unconfigured).
    scheduler.start()
    try:
        yield
    finally:
        scheduler.stop()


app = FastAPI(title="family-hub", lifespan=lifespan)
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

@app.get("/healthz")
def healthz():
    return {"status": "ok"}

_STATIC = os.path.join(os.path.dirname(__file__), "..", "static")
if os.path.isdir(_STATIC):
    app.mount("/assets", StaticFiles(directory=os.path.join(_STATIC, "assets")), name="assets")

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        # serve index.html for any non-API path so client-side routing works
        return FileResponse(os.path.join(_STATIC, "index.html"))
