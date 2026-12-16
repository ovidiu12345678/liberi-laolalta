from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import delete, or_, select
from sqlalchemy.exc import IntegrityError
from .models import AuthSession, Block, Friendship, Post, Report, User
from .permissions import blocked, friendship, visible_posts
from .schemas import Login, PostInput, PostOutput, ProfileUpdate, PublicUser, Register, VisibilityUpdate
from .security import current_user, db_session, dummy_hash, hasher, issue_token, limit_auth, optional_user
from .media import bind_media
from .services import moderation_status, notify

router = APIRouter(prefix="/api/v1")

def public_user(user):
    return PublicUser.model_validate(user).model_dump()

def target_user(db, user_id, viewer):
    user = db.get(User, user_id)
    if not user or (viewer.id != user_id and blocked(db, viewer.id, user_id)):
        raise HTTPException(404, "Profilul nu este disponibil.")
    return user

@router.get("/health")
def health():
    return {"status": "ok", "service": "liberi-laolalta", "version": "0.2.0"}

@router.post("/auth/register", status_code=201, dependencies=[Depends(limit_auth)])
def register(payload: Register, request: Request, db=Depends(db_session)):
    user = User(username=payload.username, display_name=payload.display_name, password_hash=hasher.hash(payload.password), email=str(payload.email).lower() if payload.email else None)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Numele de utilizator sau adresa de e-mail este deja folosită.")
    return {**issue_token(request, db, user), "user": {**public_user(user), "is_admin": user.is_admin}}

@router.post("/auth/login", dependencies=[Depends(limit_auth)])
def login(payload: Login, request: Request, db=Depends(db_session)):
    user = db.scalar(select(User).where(User.username == payload.username.lower().strip()))
    valid = hasher.verify(payload.password, user.password_hash if user else dummy_hash)
    if not user or not valid:
        raise HTTPException(401, "Numele de utilizator sau parola nu este corectă.")
    return {**issue_token(request, db, user), "user": {**public_user(user), "is_admin": user.is_admin}}

@router.post("/auth/logout", status_code=204)
def logout(request: Request, user=Depends(current_user), db=Depends(db_session)):
    db.execute(delete(AuthSession).where(AuthSession.id == request.state.session_id))
    db.commit()
    return Response(status_code=204)

@router.get("/me")
def me(user=Depends(current_user)):
    return {**public_user(user), "is_admin": user.is_admin, "email": user.email}

@router.patch("/me", response_model=PublicUser)
def update_profile(payload: ProfileUpdate, user=Depends(current_user), db=Depends(db_session)):
    if payload.avatar_id and payload.avatar_id != user.avatar_id:
        bind_media(db, payload.avatar_id, user.id, images_only=True)
    for key, value in payload.model_dump().items():
        setattr(user, key, value)
    db.commit()
    return user

@router.get("/users", response_model=list[PublicUser])
def users(q: str = Query(default="", max_length=60), user=Depends(current_user), db=Depends(db_session)):
    query = select(User).where(User.id != user.id)
    if q:
        # contains(autoescape=True) treats %, _ as text, not wildcard commands.
        query = query.where(or_(User.username.contains(q.lower(), autoescape=True), User.display_name.contains(q, autoescape=True)))
    excluded = select(Block.blocked_id).where(Block.blocker_id == user.id).union(select(Block.blocker_id).where(Block.blocked_id == user.id))
    return db.scalars(query.where(User.id.not_in(excluded)).order_by(User.username).limit(30)).all()

@router.get("/users/{user_id}", response_model=PublicUser)
def profile(user_id: int, user=Depends(current_user), db=Depends(db_session)):
    return target_user(db, user_id, user)

def serialize_post(post, author):
    return {"id": post.id, "body": post.body, "visibility": post.visibility, "created_at": post.created_at, "author": public_user(author), "media_id": post.media_id, "moderation_status": post.moderation_status}

@router.get("/posts", response_model=list[PostOutput])
def feed(before_id: int | None = Query(default=None, gt=0), limit: int = Query(default=20, ge=1, le=50), mine: bool = False, user=Depends(optional_user), db=Depends(db_session)):
    query = select(Post, User).join(User, User.id == Post.author_id).where(visible_posts(user.id if user else None))
    if mine:
        if not user:
            raise HTTPException(401, "Autentifică-te pentru a continua.")
        query = query.where(Post.author_id == user.id)
    if before_id:
        query = query.where(Post.id < before_id)
    return [serialize_post(post, author) for post, author in db.execute(query.order_by(Post.id.desc()).limit(limit)).all()]

@router.post("/posts", response_model=PostOutput, status_code=201)
def create_post(payload: PostInput, request: Request, user=Depends(current_user), db=Depends(db_session)):
    request.app.state.limiter.check("posts:" + str(user.id), limit=30)
    status = moderation_status(payload.body)
    bind_media(db, payload.media_id, user.id, images_only=True)
    post = Post(author_id=user.id, **payload.model_dump(), created_at=datetime.now(timezone.utc).isoformat(), moderation_status=status)
    db.add(post)
    db.commit()
    return serialize_post(post, user)

@router.get("/posts/{post_id}", response_model=PostOutput)
def get_post(post_id: int, user=Depends(optional_user), db=Depends(db_session)):
    row = db.execute(select(Post, User).join(User, User.id == Post.author_id).where(Post.id == post_id, visible_posts(user.id if user else None))).first()
    if not row:
        raise HTTPException(404, "Postarea nu este disponibilă.")
    return serialize_post(*row)

def own_post(db, post_id, user):
    post = db.scalar(select(Post).where(Post.id == post_id, Post.author_id == user.id))
    if post is None:
        raise HTTPException(404, "Postarea nu este disponibilă.")
    return post

@router.patch("/posts/{post_id}", response_model=PostOutput)
def change_visibility(post_id: int, payload: VisibilityUpdate, user=Depends(current_user), db=Depends(db_session)):
    post = own_post(db, post_id, user)
    post.visibility = payload.visibility
    db.commit()
    return serialize_post(post, user)

@router.delete("/posts/{post_id}", status_code=204)
def delete_post(post_id: int, user=Depends(current_user), db=Depends(db_session)):
    post = own_post(db, post_id, user)
    db.execute(delete(Report).where(Report.post_id == post_id))
    db.delete(post)
    db.commit()
    return Response(status_code=204)

@router.get("/friends")
def list_friends(user=Depends(current_user), db=Depends(db_session)):
    relationships = db.scalars(select(Friendship).where(or_(Friendship.low_id == user.id, Friendship.high_id == user.id)).order_by(Friendship.id.desc())).all()
    result = []
    for relationship in relationships:
        other_id = relationship.high_id if relationship.low_id == user.id else relationship.low_id
        if not blocked(db, user.id, other_id):
            result.append({"user": public_user(db.get(User, other_id)), "status": relationship.status, "incoming": relationship.requester_id != user.id})
    return result

@router.post("/friends/{user_id}", status_code=201)
def request_friend(user_id: int, request: Request, user=Depends(current_user), db=Depends(db_session)):
    if user_id == user.id:
        raise HTTPException(400, "Alege un alt utilizator.")
    target_user(db, user_id, user)
    request.app.state.limiter.check("friends:" + str(user.id), limit=20)
    if friendship(db, user.id, user_id):
        raise HTTPException(409, "Există deja o prietenie sau o cerere între voi.")
    low, high = sorted((user.id, user_id))
    db.add(Friendship(low_id=low, high_id=high, requester_id=user.id))
    notify(db, user_id, user.display_name + " ți-a trimis o cerere de prietenie.", "friend", user.id)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Există deja o cerere între voi.")
    return {"status": "pending"}

@router.post("/friends/{user_id}/accept")
def accept_friend(user_id: int, user=Depends(current_user), db=Depends(db_session)):
    target_user(db, user_id, user)
    relationship = friendship(db, user.id, user_id)
    if not relationship or relationship.requester_id == user.id or relationship.status != "pending":
        raise HTTPException(404, "Cererea nu este disponibilă.")
    relationship.status = "accepted"
    notify(db, user_id, user.display_name + " a acceptat cererea de prietenie.", "friend", user.id)
    db.commit()
    return {"status": "accepted"}

@router.delete("/friends/{user_id}", status_code=204)
def remove_friend(user_id: int, user=Depends(current_user), db=Depends(db_session)):
    relationship = friendship(db, user.id, user_id)
    if relationship:
        db.delete(relationship)
        db.commit()
    return Response(status_code=204)

@router.get("/blocks", response_model=list[PublicUser])
def list_blocks(user=Depends(current_user), db=Depends(db_session)):
    return db.scalars(select(User).join(Block, Block.blocked_id == User.id).where(Block.blocker_id == user.id)).all()

@router.post("/blocks/{user_id}", status_code=204)
def block_user(user_id: int, user=Depends(current_user), db=Depends(db_session)):
    if user_id == user.id or not db.get(User, user_id):
        raise HTTPException(400, "Alege un alt utilizator.")
    if not db.get(Block, (user.id, user_id)):
        db.add(Block(blocker_id=user.id, blocked_id=user_id))
    relationship = friendship(db, user.id, user_id)
    if relationship:
        db.delete(relationship)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        # A concurrent block request may already have inserted the pair.
        if not db.get(Block, (user.id, user_id)):
            raise
    return Response(status_code=204)

@router.delete("/blocks/{user_id}", status_code=204)
def unblock_user(user_id: int, user=Depends(current_user), db=Depends(db_session)):
    db.execute(delete(Block).where(Block.blocker_id == user.id, Block.blocked_id == user_id))
    db.commit()
    return Response(status_code=204)
