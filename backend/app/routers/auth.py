import threading
import time
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session
from app.config import get_settings
from app.db import get_db
from app.deps import current_user
from app.models.user import User, FONT_SCALES
from app.schemas.auth import LoginIn, FontScaleIn, UserOut
from app.security import SESSION_COOKIE, SESSION_MAX_AGE, read_session, sign_session
from app.services import auth as auth_service

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Failed logins per (username, client IP): (count, time of last failure). The client IP is
# Cloudflare's CF-Connecting-IP (the tunnel hides the real peer), so a stranger guessing "dad"
# slows only their own address, never the family's. Tailnet requests fall back to the peer IP.
# shortcut: in-process and reset on restart; fine for one uvicorn worker, move to the DB if that changes.
_FAILS: dict[tuple[str, str], tuple[int, float]] = {}
_LOCK = threading.Lock()   # check, bcrypt and record as one step, so a parallel burst can't skip the wait
_FREE_TRIES = 5
_MAX_TRACKED = 5000   # anonymous callers choose the names; keep the table bounded


def _record_fail(name: tuple[str, str]) -> None:
    now = time.time()
    _FAILS[name] = (_FAILS.get(name, (0, 0.0))[0] + 1, now)
    if len(_FAILS) > _MAX_TRACKED:
        # Drop the stalest names first; one being attacked right now has a recent failure and stays.
        for stale in sorted(_FAILS, key=lambda k: _FAILS[k][1])[: len(_FAILS) - _MAX_TRACKED]:
            del _FAILS[stale]


def _wait_left(name: tuple[str, str]) -> int:
    n, last = _FAILS.get(name, (0, 0.0))
    if n < _FREE_TRIES:
        return 0
    return max(0, int(last + min(2 ** (n - _FREE_TRIES), 300) - time.time()) + 1)


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    ip = request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "")
    name = (body.username.strip().lower(), ip)
    with _LOCK:
        wait = _wait_left(name)
        if wait:
            raise HTTPException(status_code=429, detail=f"Too many tries. Wait {wait} seconds and try again.",
                                headers={"Retry-After": str(wait)})
        user = auth_service.authenticate(db, body.username, body.password)
        if user is None:
            _record_fail(name)
            raise HTTPException(status_code=401, detail="Invalid username or password")
        _FAILS.pop(name, None)
    # Secure whenever the browser reached us over https (the tunnel and tailscale serve say so).
    https = request.headers.get("x-forwarded-proto", request.url.scheme) == "https"
    response.set_cookie(SESSION_COOKIE, sign_session(user.id, user.session_version),
                        max_age=SESSION_MAX_AGE, httponly=True, samesite="lax", secure=https)
    return {"user": UserOut.model_validate(user)}

@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    """Ends this account's sessions on every device, so a copied cookie stops working too."""
    token = request.cookies.get(SESSION_COOKIE)
    claims = read_session(token) if token else None
    user = db.get(User, claims[0]) if claims else None
    if user is not None and claims[1] == user.session_version:
        user.session_version += 1
        db.commit()
    response.delete_cookie(SESSION_COOKIE)
    return {"ok": True}

@router.get("/me")
def me(user: User = Depends(current_user)):
    return {"user": UserOut.model_validate(user), "app_display_name": get_settings().app_display_name}

@router.put("/me/font-scale")
def set_font_scale(body: FontScaleIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.font_scale not in FONT_SCALES:
        raise HTTPException(status_code=422, detail="font_scale must be 'compact', 'normal' or 'large'")
    auth_service.set_font_scale(db, user, body.font_scale)
    return {"ok": True}
