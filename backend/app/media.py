import io
import re
import secrets
import time
import jwt
from pathlib import Path
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import or_, select, update
from .models import Listing, Media, Message, Post, User
from .permissions import blocked, friendship, visible_posts
from .security import current_user, db_session, optional_user

router = APIRouter(prefix="/api/v1/media")
MAX_SIZE = 10 * 1024 * 1024
MAX_VIDEO = 50 * 1024 * 1024
VIDEO_SUFFIXES = (".mp4", ".m4v", ".mov", ".webm")
Image.MAX_IMAGE_PIXELS = 20_000_000

def bind_media(db, media_id, owner_id, images_only=False, visual_only=False):
    if not media_id:
        return
    media = db.get(Media, media_id)
    allowed = ("image/",) if images_only else ("image/", "video/") if visual_only else ("",)
    if not media or media.owner_id != owner_id or not media.mime.startswith(allowed):
        raise HTTPException(400, "Atașamentul nu este disponibil.")
    changed = db.execute(update(Media).where(Media.id == media_id, Media.owner_id == owner_id, Media.bound.is_(False)).values(bound=True))
    if changed.rowcount != 1:
        raise HTTPException(409, "Atașamentul a fost deja folosit. Încarcă-l din nou.")

def media_info(db, media_id):
    item = db.get(Media, media_id) if media_id else None
    return {"id": item.id, "name": item.original_name, "mime": item.mime, "size": item.size} if item else None

@router.post("", status_code=201)
async def upload(request: Request, file: UploadFile = File(...), user=Depends(current_user), db=Depends(db_session)):
    request.app.state.limiter.check("uploads:" + str(user.id), limit=12)
    original = re.sub(r"[^\w.() -]", "_", Path((file.filename or "fisier").replace("\\", "/")).name)[:120] or "fisier"
    suffix = Path(original).suffix.lower()
    limit = MAX_VIDEO if suffix in VIDEO_SUFFIXES else MAX_SIZE
    raw = await file.read(limit + 1)
    await file.close()
    if not raw or len(raw) > limit:
        raise HTTPException(413, "Videoclipul trebuie să aibă cel mult 50 MB." if limit == MAX_VIDEO else "Fișierul trebuie să aibă cel mult 10 MB.")
    if suffix in VIDEO_SUFFIXES:
        # Verificăm conținutul real, nu doar extensia: MP4/MOV au „ftyp” la octetul 4, WebM începe cu antetul EBML.
        if raw[4:8] == b"ftyp" and suffix != ".webm":
            mime = "video/quicktime" if raw[8:10] == b"qt" else "video/mp4"
        elif raw[:4] == b"\x1a\x45\xdf\xa3" and suffix == ".webm":
            mime = "video/webm"
        else:
            raise HTTPException(400, "Videoclipul nu poate fi citit. Folosește MP4, MOV sau WebM.")
    elif suffix in (".png", ".jpg", ".jpeg", ".webp"):
        try:
            with Image.open(io.BytesIO(raw)) as source:
                source.load()
                photo = ImageOps.exif_transpose(source).convert("RGB")
                photo.thumbnail((2400, 2400))
                output = io.BytesIO()
                photo.save(output, format="JPEG", quality=88)
                raw = output.getvalue()
            mime, suffix = "image/jpeg", ".jpg"
            original = Path(original).stem + ".jpg"
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise HTTPException(400, "Imaginea nu poate fi citită.")
    elif suffix == ".pdf" and raw.startswith(b"%PDF-"):
        mime = "application/pdf"
    elif suffix == ".txt":
        try:
            raw.decode("utf-8")
        except UnicodeDecodeError:
            raise HTTPException(400, "Fișierele text trebuie să folosească UTF-8.")
        mime = "text/plain"
    elif suffix in (".zip", ".docx", ".xlsx") and raw.startswith(b"PK\x03\x04"):
        mime = "application/octet-stream"
    else:
        raise HTTPException(400, "Sunt acceptate JPG, PNG, WEBP, MP4, MOV, WEBM, PDF, TXT, ZIP, DOCX și XLSX.")
    media_id = secrets.token_hex(24)
    filename = media_id + suffix
    folder = request.app.state.media_dir
    folder.mkdir(parents=True, exist_ok=True)
    (folder / filename).write_bytes(raw)
    item = Media(id=media_id, owner_id=user.id, filename=filename, original_name=original, mime=mime, size=len(raw))
    db.add(item)
    db.commit()
    return media_info(db, item.id)

def can_read(db, media, user):
    if user is not None and media.owner_id == user.id:
        return True
    if db.scalar(select(Post.id).where(Post.media_id == media.id, visible_posts(user.id if user else None)).limit(1)) is not None:
        return True
    if not user or blocked(db, user.id, media.owner_id):
        return False
    # Chat files remain private to the two participants, including direct URL access.
    relationship = friendship(db, user.id, media.owner_id)
    if relationship and relationship.status == "accepted":
        if db.scalar(select(Message.id).where(Message.media_id == media.id, or_(Message.sender_id == user.id, Message.recipient_id == user.id)).limit(1)) is not None:
            return True
    if db.scalar(select(User.id).where(User.id == media.owner_id, or_(User.avatar_id == media.id, User.cover_id == media.id))) is not None:
        return True
    return db.scalar(select(Listing.id).where(Listing.media_id == media.id, Listing.active.is_(True)).limit(1)) is not None

@router.get("/{media_id}/link")
def media_link(media_id: str, request: Request, user=Depends(optional_user), db=Depends(db_session)):
    """Adresă semnată, valabilă 15 minute, pentru <video>: browserul o redă în bucăți, fără antet de autentificare."""
    media = db.get(Media, media_id)
    if not media or not can_read(db, media, user):
        raise HTTPException(404, "Fișierul nu este disponibil.")
    token = jwt.encode({"media": media.id, "exp": int(time.time()) + 900, "aud": "liberi-media"}, request.app.state.jwt_secret, algorithm="HS256")
    return {"path": f"/media/{media.id}?sig={token}", "mime": media.mime}

@router.get("/{media_id}")
def read_media(media_id: str, request: Request, sig: str | None = Query(default=None, max_length=400), user=Depends(optional_user), db=Depends(db_session)):
    media = db.get(Media, media_id)
    if not media:
        raise HTTPException(404, "Fișierul nu este disponibil.")
    signed = False
    if sig:
        try:
            signed = jwt.decode(sig, request.app.state.jwt_secret, algorithms=["HS256"], audience="liberi-media").get("media") == media.id
        except jwt.InvalidTokenError:
            signed = False
    if not signed and not can_read(db, media, user):
        raise HTTPException(404, "Fișierul nu este disponibil.")
    path = request.app.state.media_dir / media.filename
    if not path.is_file():
        raise HTTPException(404, "Fișierul nu este disponibil.")
    inline = media.mime.startswith(("image/", "video/"))
    return FileResponse(path, media_type=media.mime, filename=media.original_name, content_disposition_type="inline" if inline else "attachment",
                        headers={"Cache-Control": "private, max-age=900" if signed else "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'"})
