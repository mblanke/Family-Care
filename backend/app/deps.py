from collections.abc import Callable
from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session
from app.db import get_db
from app.models.person import Person
from app.models.user import User
from app.security import SESSION_COOKIE, read_session

def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(SESSION_COOKIE)
    uid = read_session(token) if token else None
    user = db.get(User, uid) if uid else None
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user

def require_role(*allowed: str) -> Callable[..., User]:
    def checker(user: User = Depends(current_user)) -> User:
        if user.role not in allowed:
            raise HTTPException(status_code=403, detail="Forbidden")
        return user
    return checker


def person_for(pid: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Person:
    """Resolve a person the caller may see: 404 if unknown, 403 if a parent asks for someone else."""
    person = db.get(Person, pid)
    if person is None:
        raise HTTPException(status_code=404, detail="Person not found")
    check_person_access(user, person.id)
    return person

def check_person_access(user: User, person_id: int) -> None:
    if user.role == "parent" and user.person_id != person_id:
        raise HTTPException(status_code=403, detail="Forbidden")
