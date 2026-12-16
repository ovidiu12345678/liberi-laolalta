from sqlalchemy import and_, exists, or_, select
from .models import Block, Friendship, Post

def blocked(db, first: int, second: int):
    return db.scalar(select(exists().where(or_(and_(Block.blocker_id == first, Block.blocked_id == second), and_(Block.blocker_id == second, Block.blocked_id == first)))))

def friendship(db, first: int, second: int):
    low, high = sorted((first, second))
    return db.scalar(select(Friendship).where(Friendship.low_id == low, Friendship.high_id == high))

def visible_posts(viewer_id: int | None):
    """One SQL policy shared by feeds and direct post access; filter before pagination."""
    if viewer_id is None:
        return and_(Post.visibility == "public", Post.moderation_status == "visible")
    block_exists = exists().where(or_(and_(Block.blocker_id == viewer_id, Block.blocked_id == Post.author_id), and_(Block.blocked_id == viewer_id, Block.blocker_id == Post.author_id)))
    accepted_friend = exists().where(Friendship.status == "accepted", or_(and_(Friendship.low_id == viewer_id, Friendship.high_id == Post.author_id), and_(Friendship.high_id == viewer_id, Friendship.low_id == Post.author_id)))
    return or_(Post.author_id == viewer_id, and_(Post.moderation_status == "visible", ~block_exists, or_(Post.visibility == "public", and_(Post.visibility == "friends", accepted_friend))))
