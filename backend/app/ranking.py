"""Fluxul „Pentru tine”: ce postări vede fiecare om și în ce ordine — pe aceleași principii ca Facebook și TikTok.

1. Candidați: postările recente pe care omul are voie să le vadă (aceeași regulă de vizibilitate ca peste tot).
2. Scor pentru fiecare candidat (estimează „cât de probabil e să-l intereseze”):
   - potrivirea cu interesele lui (subiectele postării × punctele lui pe subiecte);
   - apropierea de autor (prieten, aprecieri și comentarii date, mesaje schimbate);
   - „oameni ca tine”: ce au apreciat, comentat sau vizionat până la capăt cei cu gusturi asemănătoare (filtrare colaborativă);
   - popularitatea (interacțiuni raportate la câți au văzut-o);
   - prospețimea (contează mai puțin cu fiecare zi) și penalizări (deja văzută, ascunsă).
3. Corecturi: explorare (postări noi arătate unui grup mic, ca la TikTok), diversitate (nu același autor la rând).
Fiecare postare are motivele ei („De ce văd asta?”).

Semnalele vin din: apreciere, comentariu, salvare, „Nu mă interesează”, timpul pe ecran și cât din video e vizionat.
"""
import random
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from .models import Block, Friendship, Message, Post, PostComment, PostHide, PostImpression, PostReaction, PostSave, User
from .permissions import blocked, visible_posts
from .promotions import add_topics, all_interest_vectors, interest_scores
from .schemas import PublicUser, StrictInput
from .security import current_user, db_session
from .services import moderation_status, notify, now_iso
from .topics import TOPICS, cosine, decode, plain

router = APIRouter(prefix="/api/v1")

# Reacțiile, ca la Facebook. „Furios” e tot o implicare, dar contează mai puțin ca interes.
REACTIONS = {"like": "Îmi place", "love": "Ador", "care": "Te susțin", "haha": "Haha", "wow": "Wow", "sad": "Trist", "angry": "Furios"}
REACTION_WEIGHTS = {"like": 2.0, "love": 2.5, "care": 2.5, "haha": 2.0, "wow": 2.0, "sad": 1.5, "angry": 0.5}
WEIGHTS = {"like": 2.0, "comment": 3.0, "save": 3.0, "hide": -3.0, "dwell_short": 0.5, "dwell_long": 1.0, "video_half": 1.0, "video_full": 1.0}
FRESH_HALF_LIFE_H = 36
CANDIDATES = 400
EXPLORE_EVERY = 5      # a câta poziție e rezervată unei postări noi (explorare)
EXPLORE_MAX_VIEWS = 15  # „nouă” = văzută de puțini până acum

def post_public(post: Post, author: User) -> dict:
    return {"id": post.id, "author": PublicUser.model_validate(author).model_dump()}

def visible_post(db, post_id: int, user) -> Post:
    post = db.scalar(select(Post).where(Post.id == post_id, visible_posts(user.id)))
    if not post:
        raise HTTPException(404, "Postarea nu este disponibilă.")
    return post

def stats_for(db, post_ids: list[int], viewer_id: int | None) -> dict[int, dict]:
    """Aprecieri, comentarii și ce a făcut omul care se uită, pentru mai multe postări deodată."""
    result = {pid: {"likes": 0, "comments": 0, "liked": False, "saved": False, "reaction": None, "top_reactions": []} for pid in post_ids}
    if not post_ids:
        return result
    kinds: dict[int, Counter] = defaultdict(Counter)
    for pid, kind, count in db.execute(select(PostReaction.post_id, PostReaction.kind, func.count()).where(PostReaction.post_id.in_(post_ids)).group_by(PostReaction.post_id, PostReaction.kind)):
        kinds[pid][kind] += count
    for pid, counter in kinds.items():
        result[pid]["likes"] = sum(counter.values())
        result[pid]["top_reactions"] = [kind for kind, _ in counter.most_common(3)]
    for pid, count in db.execute(select(PostComment.post_id, func.count()).where(PostComment.post_id.in_(post_ids)).group_by(PostComment.post_id)):
        result[pid]["comments"] = count
    if viewer_id:
        for pid, kind in db.execute(select(PostReaction.post_id, PostReaction.kind).where(PostReaction.post_id.in_(post_ids), PostReaction.user_id == viewer_id)):
            result[pid]["liked"] = True
            result[pid]["reaction"] = kind
        for pid in db.scalars(select(PostSave.post_id).where(PostSave.post_id.in_(post_ids), PostSave.user_id == viewer_id)):
            result[pid]["saved"] = True
    return result

def friends_of(db, user_id: int) -> set[int]:
    rows = db.scalars(select(Friendship).where(Friendship.status == "accepted", or_(Friendship.low_id == user_id, Friendship.high_id == user_id)))
    return {row.high_id if row.low_id == user_id else row.low_id for row in rows}

def author_affinity(db, user_id: int) -> dict[int, float]:
    """Cât de apropiat e omul de fiecare autor: aprecieri și comentarii date în ultimele 60 de zile, mesaje trimise."""
    since = time.time() - 60 * 86400
    affinity: Counter = Counter()
    for author, count in db.execute(select(Post.author_id, func.count()).join(PostReaction, PostReaction.post_id == Post.id)
                                    .where(PostReaction.user_id == user_id, PostReaction.created_at > since).group_by(Post.author_id)):
        affinity[author] += count
    for author, count in db.execute(select(Post.author_id, func.count()).join(PostComment, PostComment.post_id == Post.id)
                                    .where(PostComment.author_id == user_id).group_by(Post.author_id)):
        affinity[author] += 2 * count
    for peer, count in db.execute(select(Message.recipient_id, func.count()).where(Message.sender_id == user_id).group_by(Message.recipient_id)):
        affinity[peer] += min(5, 0.2 * count)
    affinity.pop(user_id, None)
    return dict(affinity)

def engagement_by(db, user_ids: list[int], post_ids: list[int]) -> dict[int, dict[int, float]]:
    """Cât s-a implicat fiecare om (dintre cei dați) cu fiecare postare: apreciere, comentariu, salvare, vizionare lungă."""
    result: dict[int, dict[int, float]] = defaultdict(lambda: defaultdict(float))
    if not user_ids or not post_ids:
        return result
    for uid, pid in db.execute(select(PostReaction.user_id, PostReaction.post_id).where(PostReaction.user_id.in_(user_ids), PostReaction.post_id.in_(post_ids))):
        result[uid][pid] += 2
    for uid, pid in db.execute(select(PostComment.author_id, PostComment.post_id).where(PostComment.author_id.in_(user_ids), PostComment.post_id.in_(post_ids))):
        result[uid][pid] += 3
    for uid, pid in db.execute(select(PostSave.user_id, PostSave.post_id).where(PostSave.user_id.in_(user_ids), PostSave.post_id.in_(post_ids))):
        result[uid][pid] += 3
    for row in db.scalars(select(PostImpression).where(PostImpression.user_id.in_(user_ids), PostImpression.post_id.in_(post_ids))):
        if row.dwell_ms >= 8000 or row.video_pct >= 80:
            result[row.user_id][row.post_id] += 1
    return result

def popularity(db, post_ids: list[int]) -> dict[int, float]:
    """Interacțiuni raportate la afișări, netezit (o postare cu 1 afișare și 1 apreciere nu „bate” una cu 100 și 40)."""
    likes = dict(db.execute(select(PostReaction.post_id, func.count()).where(PostReaction.post_id.in_(post_ids)).group_by(PostReaction.post_id)).all())
    comments = dict(db.execute(select(PostComment.post_id, func.count()).where(PostComment.post_id.in_(post_ids)).group_by(PostComment.post_id)).all())
    saves = dict(db.execute(select(PostSave.post_id, func.count()).where(PostSave.post_id.in_(post_ids)).group_by(PostSave.post_id)).all())
    views = dict(db.execute(select(PostImpression.post_id, func.count()).where(PostImpression.post_id.in_(post_ids)).group_by(PostImpression.post_id)).all())
    long_views = dict(db.execute(select(PostImpression.post_id, func.count()).where(PostImpression.post_id.in_(post_ids), or_(PostImpression.dwell_ms >= 8000, PostImpression.video_pct >= 80)).group_by(PostImpression.post_id)).all())
    return {pid: ((likes.get(pid, 0) + 2 * comments.get(pid, 0) + 2 * saves.get(pid, 0) + 0.5 * long_views.get(pid, 0) + 1) / (views.get(pid, 0) + 10), views.get(pid, 0)) for pid in post_ids}

def hours_since(iso: str) -> float:
    try:
        created = datetime.fromisoformat(iso)
    except ValueError:
        return 9999
    return max(0.0, (datetime.now(timezone.utc) - created).total_seconds() / 3600)

def normalized(values: dict[int, float]) -> dict[int, float]:
    top = max(values.values(), default=0)
    return {key: value / top for key, value in values.items()} if top > 0 else {key: 0.0 for key in values}

def rank(db, viewer, rows) -> list[tuple[Post, User, list[str]]]:
    """Ordonează candidații pentru „Pentru tine”. Întoarce (postare, autor, motive)."""
    if not rows:
        return []
    post_ids = [post.id for post, _ in rows]
    personalized = viewer.personalized_ads
    friends = friends_of(db, viewer.id)
    affinity = normalized(author_affinity(db, viewer.id))
    scores = interest_scores(db, viewer.id) if personalized else {}
    top_interest = max(scores.values(), default=0) or 1
    pop = popularity(db, post_ids)
    pop_norm = normalized({pid: value for pid, (value, _) in pop.items()})
    seen = {row.post_id: row for row in db.scalars(select(PostImpression).where(PostImpression.user_id == viewer.id, PostImpression.post_id.in_(post_ids)))}
    # Postările cu care omul a interacționat deja (apreciat, comentat, salvat) le-a „consumat”: coboară.
    engaged = set(engagement_by(db, [viewer.id], post_ids).get(viewer.id, {}))

    # „Oameni ca tine”: cei mai asemănători 20 de utilizatori și ce le-a plăcut dintre candidați.
    collaborative: dict[int, float] = defaultdict(float)
    if personalized and scores:
        neighbours = sorted(((cosine(scores, vector), uid) for uid, vector in all_interest_vectors(db, exclude=viewer.id).items()), reverse=True)
        neighbours = [(similarity, uid) for similarity, uid in neighbours[:20] if similarity >= 0.2]
        engagement = engagement_by(db, [uid for _, uid in neighbours], post_ids)
        for similarity, uid in neighbours:
            for pid, amount in engagement.get(uid, {}).items():
                collaborative[pid] += similarity * amount
    cf_norm = normalized({pid: collaborative.get(pid, 0) for pid in post_ids})

    scored = []
    for post, author in rows:
        topics = decode(post.topics)
        topic_match = sum(scores.get(topic, 0) * weight for topic, weight in topics.items()) / top_interest if topics else 0
        topic_match = min(1.0, topic_match)
        fresh = 0.5 ** (hours_since(post.created_at) / FRESH_HALF_LIFE_H)
        is_friend = author.id in friends
        value = (0.35 * topic_match + 0.25 * affinity.get(author.id, 0) + 0.2 * cf_norm[post.id] + 0.2 * pop_norm[post.id] + 0.05) * fresh
        if is_friend:
            value += 0.5 * fresh  # ca la Facebook: prietenii au prioritate
        impression = seen.get(post.id)
        if (impression and impression.dwell_ms >= 2000) or post.id in engaged:
            value *= 0.3  # deja văzută cu atenție sau cu care a interacționat: lasă loc noutăților
        if author.id == viewer.id and hours_since(post.created_at) > 1:
            value *= 0.3
        reasons = []
        if author.id == viewer.id:
            reasons.append("Postarea ta")
        elif is_friend:
            reasons.append(f"Ești prieten cu {author.display_name}")
        if affinity.get(author.id, 0) >= 0.3 and author.id != viewer.id:
            reasons.append(f"Interacționezi des cu {author.display_name}")
        best_topic = max(topics, key=lambda topic: scores.get(topic, 0) * topics[topic], default=None)
        if best_topic and topic_match >= 0.15:
            reasons.append(f"Te interesează: {TOPICS[best_topic].lower()}")
        if cf_norm[post.id] >= 0.3:
            reasons.append("Le-a plăcut oamenilor cu gusturi asemănătoare cu ale tale")
        if pop_norm[post.id] >= 0.6 and pop[post.id][1] >= 5:
            reasons.append("E populară acum în comunitate")
        scored.append([value, post, author, reasons or ["Postare recentă din comunitate"], pop[post.id][1]])
    scored.sort(key=lambda item: -item[0])

    # Explorare: o parte din poziții merg la postări noi, văzute de puțini — dacă plac, popularitatea lor crește singură.
    explore_pool = [item for item in scored if item[4] < EXPLORE_MAX_VIEWS and item[2].id != viewer.id and item[1].id not in seen]
    random.shuffle(explore_pool)
    ordered, used = [], set()
    main = iter(scored)
    while len(used) < len(scored):
        if (len(ordered) + 1) % EXPLORE_EVERY == 0 and explore_pool:
            item = explore_pool.pop()
            if item[1].id in used:
                continue
            item[3] = item[3] + ["O postare nouă pe care o arătăm unui grup mic, ca să vedem dacă place"]
        else:
            item = next(main, None)
            if item is None:
                break
            if item[1].id in used:
                continue
        used.add(item[1].id)
        ordered.append(item)

    # Diversitate: nu doi la rând de la același autor (dacă se poate).
    result: list = []
    pending = ordered[:]
    while pending:
        pick = next((index for index, item in enumerate(pending) if not result or item[2].id != result[-1][2].id), 0)
        result.append(pending.pop(pick))
    return [(post, author, reasons) for _, post, author, reasons, _ in result]

class FeedInput(StrictInput):
    mode: Literal["pentru-tine", "prieteni", "noi"] = "pentru-tine"
    exclude: list[int] = Field(default=[], max_length=600)
    limit: int = Field(default=15, ge=1, le=30)

@router.post("/feed")
def feed(payload: FeedInput, user=Depends(current_user), db=Depends(db_session)):
    from .routes import serialize_post
    hidden = select(PostHide.post_id).where(PostHide.user_id == user.id)
    query = select(Post, User).join(User, User.id == Post.author_id).where(visible_posts(user.id), Post.id.not_in(hidden))
    if payload.exclude:
        query = query.where(Post.id.not_in(payload.exclude))
    if payload.mode == "prieteni":
        query = query.where(Post.author_id.in_(friends_of(db, user.id) | {user.id}))
    rows = db.execute(query.order_by(Post.id.desc()).limit(payload.limit if payload.mode != "pentru-tine" else CANDIDATES)).all()
    if payload.mode == "pentru-tine":
        picked = rank(db, user, rows)[:payload.limit]
    else:
        picked = [(post, author, []) for post, author in rows]
    stats = stats_for(db, [post.id for post, _, _ in picked], user.id)
    return {"posts": [serialize_post(db, post, author, stats[post.id], reasons) for post, author, reasons in picked],
            "more": len(picked) == payload.limit}

# ---------- Interacțiuni ----------

def interest_signal(db, user, post: Post, weight: float):
    if post.author_id != user.id:
        add_topics(db, user, decode(post.topics), weight)

class ReactInput(StrictInput):
    kind: Literal["like", "love", "care", "haha", "wow", "sad", "angry"] = "like"

def set_reaction(db, request, user, post_id: int, kind: str, toggle_same: bool):
    """Pune, schimbă sau scoate reacția (aceeași reacție a doua oară o scoate, ca la Facebook)."""
    post = visible_post(db, post_id, user)
    existing = db.get(PostReaction, (post.id, user.id))
    if existing and (existing.kind == kind or kind is None) and toggle_same:
        db.delete(existing)
        db.commit()
    elif existing:
        existing.kind = kind
        db.commit()
    else:
        request.app.state.limiter.check("likes:" + str(user.id), limit=120)
        db.add(PostReaction(post_id=post.id, user_id=user.id, created_at=int(time.time()), kind=kind))
        if post.author_id != user.id:
            verb = "a apreciat" if kind == "like" else f"a reacționat cu „{REACTIONS[kind]}” la"
            notify(db, post.author_id, f"{user.display_name} {verb} postarea ta.", "like", user.id)
        db.commit()
        interest_signal(db, user, post, REACTION_WEIGHTS[kind])
    return stats_for(db, [post.id], user.id)[post.id]

@router.post("/posts/{post_id}/like")
def like(post_id: int, request: Request, user=Depends(current_user), db=Depends(db_session)):
    """Apăsare scurtă: pune „Îmi place” sau scoate reacția existentă."""
    post = visible_post(db, post_id, user)
    existing = db.get(PostReaction, (post.id, user.id))
    return set_reaction(db, request, user, post_id, existing.kind if existing else "like", toggle_same=True)

@router.post("/posts/{post_id}/react")
def react(post_id: int, payload: ReactInput, request: Request, user=Depends(current_user), db=Depends(db_session)):
    """Reacție aleasă din bară (ținut apăsat): o pune sau o schimbă; aceeași reacție o scoate."""
    return set_reaction(db, request, user, post_id, payload.kind, toggle_same=True)

@router.post("/posts/{post_id}/save")
def save(post_id: int, user=Depends(current_user), db=Depends(db_session)):
    post = visible_post(db, post_id, user)
    existing = db.get(PostSave, (post.id, user.id))
    if existing:
        db.delete(existing)
        db.commit()
    else:
        db.add(PostSave(post_id=post.id, user_id=user.id))
        db.commit()
        interest_signal(db, user, post, WEIGHTS["save"])
    return stats_for(db, [post.id], user.id)[post.id]

@router.post("/posts/{post_id}/hide", status_code=204)
def hide(post_id: int, user=Depends(current_user), db=Depends(db_session)):
    post = visible_post(db, post_id, user)
    if not db.get(PostHide, (post.id, user.id)):
        db.add(PostHide(post_id=post.id, user_id=user.id))
        db.commit()
        interest_signal(db, user, post, WEIGHTS["hide"])
    return Response(status_code=204)

class CommentInput(StrictInput):
    body: str = Field(min_length=1, max_length=1000)

def comment_output(comment: PostComment, author: User, viewer_id: int, post_author: int) -> dict:
    return {"id": comment.id, "body": comment.body, "created_at": comment.created_at, "author": PublicUser.model_validate(author).model_dump(),
            "can_delete": viewer_id in (comment.author_id, post_author)}

@router.get("/posts/{post_id}/comments")
def comments(post_id: int, user=Depends(current_user), db=Depends(db_session)):
    post = visible_post(db, post_id, user)
    rows = db.execute(select(PostComment, User).join(User, User.id == PostComment.author_id).where(PostComment.post_id == post.id).order_by(PostComment.id).limit(200)).all()
    return [comment_output(comment, author, user.id, post.author_id) for comment, author in rows if not blocked(db, user.id, author.id)]

@router.post("/posts/{post_id}/comments", status_code=201)
def add_comment(post_id: int, payload: CommentInput, request: Request, user=Depends(current_user), db=Depends(db_session)):
    post = visible_post(db, post_id, user)
    body = payload.body.strip()
    if not body:
        raise HTTPException(422, "Scrie un comentariu.")
    request.app.state.limiter.check("comments:" + str(user.id), limit=30)
    if moderation_status(body) != "visible":
        raise HTTPException(422, "Comentariul necesită revizuire. Reformulează-l, te rog.")
    comment = PostComment(post_id=post.id, author_id=user.id, body=body, created_at=now_iso())
    db.add(comment)
    if post.author_id != user.id:
        notify(db, post.author_id, f"{user.display_name} a comentat la postarea ta.", "comment", user.id)
    db.commit()
    interest_signal(db, user, post, WEIGHTS["comment"])
    return comment_output(comment, user, user.id, post.author_id)

@router.delete("/comments/{comment_id}", status_code=204)
def delete_comment(comment_id: int, user=Depends(current_user), db=Depends(db_session)):
    comment = db.get(PostComment, comment_id)
    post = db.get(Post, comment.post_id) if comment else None
    if not comment or user.id not in (comment.author_id, post.author_id):
        raise HTTPException(404, "Comentariul nu este disponibil.")
    db.delete(comment)
    db.commit()
    return Response(status_code=204)

class SignalItem(BaseModel):
    post_id: int = Field(gt=0)
    dwell_ms: int = Field(default=0, ge=0, le=600_000)
    video_pct: int = Field(default=0, ge=0, le=100)

class SignalsInput(StrictInput):
    items: list[SignalItem] = Field(max_length=50)

@router.post("/signals", status_code=204)
def signals(payload: SignalsInput, request: Request, user=Depends(current_user), db=Depends(db_session)):
    """Semnalele implicite trimise de aplicație: cât a stat o postare pe ecran și cât din video s-a văzut."""
    request.app.state.limiter.check("signals:" + str(user.id), limit=60)
    now = int(time.time())
    for item in payload.items:
        post = db.scalar(select(Post).where(Post.id == item.post_id, visible_posts(user.id)))
        if not post:
            continue
        row = db.get(PostImpression, (post.id, user.id))
        if row is None:
            row = PostImpression(post_id=post.id, user_id=user.id, first_at=now, dwell_ms=0, video_pct=0)
            db.add(row)
        before_dwell, before_video = row.dwell_ms, row.video_pct
        row.dwell_ms = min(before_dwell + min(item.dwell_ms, 120_000), 3_600_000)
        row.video_pct = max(before_video, item.video_pct)
        db.commit()
        weight = 0.0
        if before_dwell < 3000 <= row.dwell_ms:
            weight += WEIGHTS["dwell_short"]
        if before_dwell < 8000 <= row.dwell_ms:
            weight += WEIGHTS["dwell_long"]
        if before_video < 50 <= row.video_pct:
            weight += WEIGHTS["video_half"]
        if before_video < 90 <= row.video_pct:
            weight += WEIGHTS["video_full"]
        if weight:
            interest_signal(db, user, post, weight)
    return Response(status_code=204)

# ---------- Persoane pe care le-ai putea cunoaște ----------

@router.get("/suggestions")
def suggestions(user=Depends(current_user), db=Depends(db_session)):
    """Ca la Facebook: prieteni comuni, același oraș, gusturi asemănătoare."""
    mine = friends_of(db, user.id)
    related = {row.high_id if row.low_id == user.id else row.low_id for row in db.scalars(select(Friendship).where(or_(Friendship.low_id == user.id, Friendship.high_id == user.id)))}
    blocked_ids = set(db.scalars(select(Block.blocked_id).where(Block.blocker_id == user.id))) | set(db.scalars(select(Block.blocker_id).where(Block.blocked_id == user.id)))
    my_tastes = interest_scores(db, user.id) if user.personalized_ads else {}
    vectors = all_interest_vectors(db, exclude=user.id) if my_tastes else {}
    result = []
    for person in db.scalars(select(User).where(User.id != user.id, User.email_verified.is_(True)).limit(2000)):
        if person.id in related or person.id in blocked_ids:
            continue
        mutual = len(mine & friends_of(db, person.id)) if mine else 0
        same_city = bool(user.city and plain(person.city) == plain(user.city))
        taste = cosine(my_tastes, vectors.get(person.id, {})) if my_tastes and person.personalized_ads else 0
        score = 3 * mutual + (1 if same_city else 0) + 2 * taste
        if score <= 0:
            continue
        reasons = []
        if mutual:
            reasons.append(f"{mutual} {'prieten comun' if mutual == 1 else 'prieteni comuni'}")
        if same_city:
            reasons.append(f"Tot din {person.city}")
        if taste >= 0.5:
            reasons.append("Gusturi asemănătoare")
        result.append((score, {"user": PublicUser.model_validate(person).model_dump(), "reasons": reasons}))
    result.sort(key=lambda item: -item[0])
    return [item for _, item in result[:10]]

def backfill_topics(session_factory):
    """La pornire: postările vechi (de dinainte de recunoașterea subiectelor) primesc și ele subiecte."""
    from .topics import classify, encode
    with session_factory() as db:
        for post in db.scalars(select(Post).where(Post.topics == "")):
            post.topics = encode(classify(post.body)) or "-"
        db.commit()
