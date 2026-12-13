from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.user import User, default_font_scale
from app.security import hash_password, verify_password


def create_user(db: Session, *, username: str, password: str, display_name: str,
                role: str, person_id: int | None = None) -> User:
    u = User(username=username, password_hash=hash_password(password),
             display_name=display_name, role=role, person_id=person_id,
             font_scale=default_font_scale(role))
    db.add(u); db.commit(); db.refresh(u)
    return u


# Checked when the user is unknown, so a miss costs the same bcrypt time as a wrong password.
_DUMMY_HASH = hash_password("timing-equaliser")


def authenticate(db: Session, username: str, password: str) -> User | None:
    u = db.scalar(select(User).where(User.username == username))
    if u is None or not u.is_active:
        verify_password(password, _DUMMY_HASH)
        return None
    if not verify_password(password, u.password_hash):
        return None
    return u


def set_font_scale(db: Session, user: User, font_scale: str) -> None:
    user.font_scale = font_scale
    db.commit()
