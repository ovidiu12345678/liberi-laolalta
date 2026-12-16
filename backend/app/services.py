import os
from datetime import datetime, timezone
import httpx
from fastapi import HTTPException
from .models import Notification

def now_iso():
    return datetime.now(timezone.utc).isoformat()

def notify(db, user_id, text, kind, actor_id=None):
    db.add(Notification(user_id=user_id, actor_id=actor_id, text=text, kind=kind, created_at=now_iso()))

def moderation_status(text):
    terms = [term.strip().casefold() for term in os.getenv("MODERATION_BLOCK_TERMS", "").split(",") if term.strip()]
    if any(term in text.casefold() for term in terms):
        return "pending"
    if os.getenv("AI_MODERATION_ENABLED", "false").lower() != "true":
        return "visible"
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise HTTPException(503, "Verificarea automată nu este disponibilă momentan.")
    try:
        response = httpx.post("https://api.openai.com/v1/moderations", headers={"Authorization": "Bearer " + api_key}, json={"model": "omni-moderation-latest", "input": text}, timeout=15)
        response.raise_for_status()
        return "pending" if response.json()["results"][0]["flagged"] else "visible"
    except (httpx.HTTPError, KeyError, ValueError, IndexError):
        # A provider outage must not accidentally approve unchecked content.
        return "pending"
