from datetime import date
from sqlalchemy import Boolean, Date, Float, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from .database import Base

class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(60))
    password_hash: Mapped[str] = mapped_column(String(255))
    bio: Mapped[str] = mapped_column(String(500), default="")
    theme: Mapped[str] = mapped_column(String(20), default="padure")
    email: Mapped[str | None] = mapped_column(String(254), unique=True, nullable=True)
    avatar_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    stripe_account_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    # Conturile noi pornesc neconfirmate (vezi înregistrarea); cele vechi rămân confirmate la adăugarea coloanei.
    email_verified: Mapped[bool] = mapped_column(Boolean, default=True)
    cover_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    birth_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    city: Mapped[str] = mapped_column(String(80), default="")
    country: Mapped[str] = mapped_column(String(80), default="")
    education: Mapped[str] = mapped_column(String(300), default="")
    occupation: Mapped[str] = mapped_column(String(120), default="")
    phone: Mapped[str] = mapped_column(String(30), default="")
    contact_email: Mapped[str] = mapped_column(String(254), default="")
    website: Mapped[str] = mapped_column(String(200), default="")
    # Cine vede datele de contact și data nașterii: public | friends | private.
    contact_visibility: Mapped[str] = mapped_column(String(12), default="friends")
    gender: Mapped[str] = mapped_column(String(1), default="")  # "", "f" sau "m"; opțional, privat
    # Promovări alese după interese; omul le poate opri oricând din setări.
    personalized_ads: Mapped[bool] = mapped_column(Boolean, default=True)

class AuthSession(Base):
    __tablename__ = "auth_sessions"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    expires_at: Mapped[int] = mapped_column(index=True)

class Post(Base):
    __tablename__ = "posts"
    id: Mapped[int] = mapped_column(primary_key=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    body: Mapped[str] = mapped_column(Text)
    visibility: Mapped[str] = mapped_column(String(12), index=True)
    created_at: Mapped[str] = mapped_column(String(40))
    media_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    moderation_status: Mapped[str] = mapped_column(String(20), default="visible")
    # Subiectele recunoscute automat din text, ex. „gatit:1,natura:0.5”.
    topics: Mapped[str] = mapped_column(String(300), default="")

class Friendship(Base):
    __tablename__ = "friendships"
    __table_args__ = (UniqueConstraint("low_id", "high_id", name="uq_friend_pair"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    low_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    high_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    requester_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(12), default="pending")

class Block(Base):
    __tablename__ = "blocks"
    blocker_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    blocked_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)

class Media(Base):
    __tablename__ = "media"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    filename: Mapped[str] = mapped_column(String(100))
    mime: Mapped[str] = mapped_column(String(40))
    original_name: Mapped[str] = mapped_column(String(120))
    size: Mapped[int]
    bound: Mapped[bool] = mapped_column(Boolean, default=False)

class Message(Base):
    __tablename__ = "messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    recipient_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[str] = mapped_column(String(40))
    client_id: Mapped[str] = mapped_column(String(64))
    media_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    __table_args__ = (UniqueConstraint("sender_id", "client_id", name="uq_chat_client_id"),)

class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    text: Mapped[str] = mapped_column(String(300))
    kind: Mapped[str] = mapped_column(String(30))
    created_at: Mapped[str] = mapped_column(String(40))
    read: Mapped[bool] = mapped_column(Boolean, default=False)

class PasswordReset(Base):
    __tablename__ = "password_resets"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    expires_at: Mapped[int]

class Report(Base):
    __tablename__ = "reports"
    id: Mapped[int] = mapped_column(primary_key=True)
    reporter_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id"))
    reason: Mapped[str] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(20), default="pending")

class Listing(Base):
    __tablename__ = "listings"
    id: Mapped[int] = mapped_column(primary_key=True)
    seller_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(Text)
    price_bani: Mapped[int]
    media_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    category: Mapped[str] = mapped_column(String(30), default="altele", index=True)

class Order(Base):
    __tablename__ = "orders"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    buyer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    seller_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id"))
    amount_bani: Mapped[int]
    fee_bani: Mapped[int]
    status: Mapped[str] = mapped_column(String(30), default="created")
    checkout_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    payment_intent: Mapped[str | None] = mapped_column(String(100), nullable=True)

class StripeEvent(Base):
    __tablename__ = "stripe_events"
    id: Mapped[str] = mapped_column(String(100), primary_key=True)

class ConversationRead(Base):
    """Până la ce mesaj a citit un utilizator conversația cu un prieten."""
    __tablename__ = "conversation_reads"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    peer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    last_read_id: Mapped[int] = mapped_column(default=0)

class LiveStream(Base):
    """Un live video. Cât timp e deschis, starea (spectatori, jocuri) stă în memoria serverului."""
    __tablename__ = "live_streams"
    id: Mapped[int] = mapped_column(primary_key=True)
    host_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    visibility: Mapped[str] = mapped_column(String(12), default="friends")
    started_at: Mapped[str] = mapped_column(String(40))
    ended_at: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)

class EmailVerification(Base):
    """Codul de 6 cifre trimis pe e-mail la crearea contului (păstrăm doar amprenta lui)."""
    __tablename__ = "email_verifications"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[int]
    attempts: Mapped[int] = mapped_column(default=0)

class Interest(Base):
    """Cât de mult îl interesează pe un om o categorie (puncte care scad în timp)."""
    __tablename__ = "interests"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    category: Mapped[str] = mapped_column(String(30), primary_key=True)
    score: Mapped[float] = mapped_column(Float, default=0.0)
    updated_at: Mapped[int]

class Promotion(Base):
    """Promovarea gratuită a unui anunț către un public ales."""
    __tablename__ = "promotions"
    id: Mapped[int] = mapped_column(primary_key=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id"), index=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    target: Mapped[str] = mapped_column(Text)
    starts_at: Mapped[int]
    ends_at: Mapped[int] = mapped_column(index=True)
    stopped: Mapped[bool] = mapped_column(Boolean, default=False)
    impressions: Mapped[int] = mapped_column(default=0)
    clicks: Mapped[int] = mapped_column(default=0)

class PromotionView(Base):
    """Afișările pe zi și persoană: limita zilnică și clicurile unice."""
    __tablename__ = "promotion_views"
    promotion_id: Mapped[int] = mapped_column(ForeignKey("promotions.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    day: Mapped[int] = mapped_column(primary_key=True)
    count: Mapped[int] = mapped_column(default=0)
    clicked: Mapped[bool] = mapped_column(Boolean, default=False)

class PromotionHide(Base):
    """„Nu mă interesează”: promovarea nu mai apare pentru acest om."""
    __tablename__ = "promotion_hides"
    promotion_id: Mapped[int] = mapped_column(ForeignKey("promotions.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)

class PostReaction(Base):
    """Reacția unui om la o postare (o singură reacție pe om): like, love, care, haha, wow, sad, angry."""
    __tablename__ = "post_reactions"
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True, index=True)
    created_at: Mapped[int]
    kind: Mapped[str] = mapped_column(String(10), default="like")

class PostComment(Base):
    __tablename__ = "post_comments"
    id: Mapped[int] = mapped_column(primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id"), index=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    body: Mapped[str] = mapped_column(String(1000))
    created_at: Mapped[str] = mapped_column(String(40))

class PostSave(Base):
    """Postare salvată pentru mai târziu (semnal puternic de interes)."""
    __tablename__ = "post_saves"
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True, index=True)

class PostHide(Base):
    """„Nu mă interesează”: postarea dispare din flux și subiectele ei contează mai puțin pentru om."""
    __tablename__ = "post_hides"
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True, index=True)

class PostImpression(Base):
    """Ce a văzut omul și cât: secunde pe ecran și cât la sută din video (semnalele implicite)."""
    __tablename__ = "post_impressions"
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True, index=True)
    first_at: Mapped[int]
    dwell_ms: Mapped[int] = mapped_column(default=0)
    video_pct: Mapped[int] = mapped_column(default=0)
