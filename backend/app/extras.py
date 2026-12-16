import hashlib
import json
import os
import secrets
import smtplib
import ssl
import time
from email.message import EmailMessage
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import EmailStr, Field
from sqlalchemy import delete, select
from .models import AuthSession, Notification, PasswordReset, Post, Report, User
from .permissions import blocked, visible_posts
from .schemas import StrictInput
from .security import current_user, db_session, hasher, limit_auth

router = APIRouter(prefix="/api/v1")

class ResetRequest(StrictInput):
    email: EmailStr

class ResetPassword(StrictInput):
    token: str = Field(min_length=30, max_length=200)
    password: str = Field(min_length=12, max_length=128)

def send_reset(email, token, folder):
    url = os.getenv("FRONTEND_URL", "http://127.0.0.1:5173/").rstrip("/") + "/#/reset?token=" + token
    message = EmailMessage()
    message["Subject"] = "Schimbarea parolei — Liberi laolaltă"
    message["From"] = os.getenv("SMTP_FROM", "noreply@example.invalid")
    message["To"] = email
    message.set_content("Ai cerut schimbarea parolei. Linkul expiră în 20 de minute:\n" + url + "\nDacă nu ai cerut schimbarea, ignoră acest mesaj.")
    if os.getenv("EMAIL_DELIVERY", "file") == "smtp":
        with smtplib.SMTP(os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT", "587")), timeout=15) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            smtp.send_message(message)
    else:
        folder.mkdir(parents=True, exist_ok=True)
        (folder / (secrets.token_hex(16) + ".eml")).write_text(message.as_string(), encoding="utf-8")

@router.post("/auth/forgot-password", dependencies=[Depends(limit_auth)], status_code=202)
def forgot_password(payload: ResetRequest, request: Request, db=Depends(db_session)):
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()))
    if user:
        token = secrets.token_urlsafe(48)
        digest = hashlib.sha256(token.encode()).hexdigest()
        db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
        db.add(PasswordReset(token_hash=digest, user_id=user.id, expires_at=int(time.time()) + 1200))
        db.commit()
        try:
            send_reset(user.email, token, request.app.state.outbox_dir)
        except (OSError, KeyError, smtplib.SMTPException):
            # Keep the public answer identical for existing and unknown addresses.
            request.app.state.delivery_failures += 1
    return {"detail": "Dacă există un cont cu această adresă, vei primi instrucțiunile de recuperare."}

@router.post("/auth/reset-password", dependencies=[Depends(limit_auth)])
def reset_password(payload: ResetPassword, db=Depends(db_session)):
    digest = hashlib.sha256(payload.token.encode()).hexdigest()
    reset = db.get(PasswordReset, digest)
    if not reset or reset.expires_at <= time.time():
        raise HTTPException(400, "Linkul a expirat sau a fost deja folosit.")
    user_id = reset.user_id
    consumed = db.execute(delete(PasswordReset).where(PasswordReset.token_hash == digest, PasswordReset.expires_at > int(time.time())))
    if consumed.rowcount != 1:
        raise HTTPException(400, "Linkul a fost deja folosit.")
    db.get(User, user_id).password_hash = hasher.hash(payload.password)
    db.execute(delete(AuthSession).where(AuthSession.user_id == user_id))
    db.commit()
    return {"detail": "Parola a fost schimbată. Te poți autentifica."}

@router.get("/notifications")
def notifications(user=Depends(current_user), db=Depends(db_session)):
    rows = db.scalars(select(Notification).where(Notification.user_id == user.id).order_by(Notification.id.desc()).limit(100)).all()
    return [{"id": row.id, "text": row.text, "kind": row.kind, "read": row.read, "created_at": row.created_at} for row in rows if row.actor_id is None or not blocked(db, user.id, row.actor_id)]

@router.post("/notifications/{notification_id}/read", status_code=204)
def read_notification(notification_id: int, user=Depends(current_user), db=Depends(db_session)):
    row = db.scalar(select(Notification).where(Notification.id == notification_id, Notification.user_id == user.id))
    if not row:
        raise HTTPException(404, "Notificarea nu este disponibilă.")
    row.read = True
    db.commit()
    return Response(status_code=204)

class ReportInput(StrictInput):
    reason: str = Field(min_length=5, max_length=500)

def admin_user(user=Depends(current_user)):
    if not user.is_admin:
        raise HTTPException(403, "Această zonă este disponibilă moderatorilor.")
    return user

@router.post("/posts/{post_id}/report", status_code=201)
def report_post(post_id: int, payload: ReportInput, request: Request, user=Depends(current_user), db=Depends(db_session)):
    post = db.scalar(select(Post).where(Post.id == post_id, visible_posts(user.id)))
    if not post:
        raise HTTPException(404, "Postarea nu este disponibilă.")
    request.app.state.limiter.check("reports:" + str(user.id), limit=10)
    existing = db.scalar(select(Report).where(Report.post_id == post_id, Report.reporter_id == user.id, Report.status == "pending"))
    if not existing:
        db.add(Report(post_id=post_id, reporter_id=user.id, reason=payload.reason.strip()))
        db.commit()
    return {"detail": "Raportarea a fost trimisă moderatorilor."}

@router.get("/moderation")
def moderation_queue(user=Depends(admin_user), db=Depends(db_session)):
    reported_ids = select(Report.post_id).where(Report.status == "pending")
    posts = db.scalars(select(Post).where((Post.id.in_(reported_ids)) | (Post.moderation_status == "pending")).limit(100)).all()
    return [{"id": post.id, "body": post.body, "status": post.moderation_status, "reasons": list(db.scalars(select(Report.reason).where(Report.post_id == post.id, Report.status == "pending")))} for post in posts]

class ModerationInput(StrictInput):
    visible: bool

@router.post("/moderation/{post_id}")
def moderate(post_id: int, payload: ModerationInput, user=Depends(admin_user), db=Depends(db_session)):
    post = db.get(Post, post_id)
    if not post:
        raise HTTPException(404, "Postarea nu este disponibilă.")
    post.moderation_status = "visible" if payload.visible else "hidden"
    for report in db.scalars(select(Report).where(Report.post_id == post.id, Report.status == "pending")):
        report.status = "resolved"
    db.commit()
    return {"status": post.moderation_status}
