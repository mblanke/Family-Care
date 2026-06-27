from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.clock import local_today
from app.db import get_db
from app.deps import current_user, require_role
from app.models.user import User
from app.schemas.voice import InterpretIn, IntentOut, ExecuteIn, ExecuteOut
from app.services import voice_intent

router = APIRouter(prefix="/api/voice", tags=["voice"])
# Same stance as logging BP / marking pills: any signed-in role may use voice.
_user = require_role("admin", "family", "parent")


@router.post("/interpret", response_model=IntentOut)
def interpret(body: InterpretIn, db: Session = Depends(get_db), user: User = Depends(_user)):
    """Classify a spoken transcript into a structured intent (no writes happen here).
    A parent's own person is the default subject, so 'I took my pills' resolves to them."""
    try:
        intent = voice_intent.interpret(db, body.transcript, default_person_id=user.person_id)
    except voice_intent.VoiceUnavailable as e:
        raise HTTPException(503, str(e))
    return IntentOut(**intent.to_dict())


@router.post("/execute", response_model=ExecuteOut)
def execute(body: ExecuteIn, db: Session = Depends(get_db), user: User = Depends(_user)):
    """Perform a confirmed intent. The client echoes back the intent returned by /interpret."""
    intent = voice_intent.Intent(action=body.action, params=body.params)
    result = voice_intent.execute_intent(db, intent, user=user, today=local_today())
    return ExecuteOut(**result)
