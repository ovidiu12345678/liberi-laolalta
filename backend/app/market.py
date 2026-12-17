import os
import secrets
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
import stripe
from .media import bind_media, media_info
from .models import Listing, Order, StripeEvent, User
from .permissions import blocked
from .schemas import PublicUser, StrictInput
from .security import current_user, db_session
from .services import moderation_status, notify
from .promotions import CATEGORIES, TOPICS, Category, add_interest, listing_output, plain

router = APIRouter(prefix="/api/v1")

class ListingInput(StrictInput):
    title: str = Field(min_length=3, max_length=100)
    description: str = Field(min_length=5, max_length=3000)
    price_bani: int = Field(gt=0, le=10_000_000)
    media_id: str | None = None
    category: Category = "altele"

def payments_mode():
    """'stripe' cu chei de test Stripe, 'simulare' pentru teste locale fără bani reali, altfel None."""
    if os.getenv("STRIPE_SECRET_KEY", "").startswith("sk_test_"):
        return "stripe"
    if os.getenv("PAYMENTS_MODE", "").lower() == "simulare" and os.getenv("ENVIRONMENT", "development").lower() != "production":
        return "simulare"
    return None

def fee_for(amount_bani: int):
    fee_bps = int(os.getenv("PLATFORM_FEE_BPS", "0"))
    if not 0 <= fee_bps <= 3000:
        raise HTTPException(503, "Configurarea comisionului nu este validă.")
    return amount_bani * fee_bps // 10000

def buyer_order(db, order_id: str, user_id: int):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.buyer_id == user_id))
    if not order:
        raise HTTPException(404, "Comanda nu există.")
    return order

def mark_paid(db, order: Order, payment_intent: str):
    order.status = "paid"
    order.payment_intent = payment_intent
    listing = db.get(Listing, order.listing_id)
    notify(db, order.buyer_id, f"Plata pentru „{listing.title}” a fost confirmată.", "order")
    notify(db, order.seller_id, f"Ai primit o comandă plătită pentru „{listing.title}”.", "order", order.buyer_id)

def payment_key():
    key = os.getenv("STRIPE_SECRET_KEY", "")
    if not key.startswith("sk_test_"):
        raise HTTPException(503, "Plățile de test nu sunt configurate. Plata reală nu este activată în această versiune locală.")
    return key

@router.get("/capabilities")
def capabilities():
    mode = payments_mode()
    return {"payments": mode is not None, "payments_mode": mode or "off", "platform_fee_bps": int(os.getenv("PLATFORM_FEE_BPS", "0")), "email_delivery": os.getenv("EMAIL_DELIVERY", "file"), "ai_moderation": os.getenv("AI_MODERATION_ENABLED", "false").lower() == "true",
            "categories": [{"id": key, "label": label} for key, label in CATEGORIES.items()],
            "topics": [{"id": key, "label": label} for key, label in TOPICS.items()]}

def once_per_hour(request, key):
    """Același semnal de interes se numără cel mult o dată pe oră (deschideri repetate nu umflă punctele)."""
    try:
        request.app.state.limiter.check(key, limit=1, seconds=3600)
        return True
    except HTTPException:
        return False

@router.get("/market")
def listings(request: Request, q: str = Query(default="", max_length=80), category: str = Query(default="", max_length=30),
             city: str = Query(default="", max_length=80), user=Depends(current_user), db=Depends(db_session)):
    query = select(Listing, User).join(User, User.id == Listing.seller_id).where(Listing.active.is_(True))
    if category in CATEGORIES:
        query = query.where(Listing.category == category)
        if once_per_hour(request, f"interest:category:{user.id}:{category}"):
            add_interest(db, user, category, 0.5)
    rows = db.execute(query.order_by(Listing.id.desc()).limit(300)).all()
    words, place = plain(q).split(), plain(city)
    result = []
    for item, seller in rows:
        if blocked(db, user.id, seller.id):
            continue
        if words and not all(word in plain(item.title + " " + item.description) for word in words):
            continue
        if place and plain(seller.city) != place:
            continue
        result.append(listing_output(db, item, seller, user))
    return result[:100]

@router.post("/market/{listing_id}/view", status_code=204)
def view_listing(listing_id: int, request: Request, user=Depends(current_user), db=Depends(db_session)):
    """Cineva a deschis detaliile anunțului: semnal de interes pentru categoria lui."""
    listing = db.get(Listing, listing_id)
    if listing and listing.active and listing.seller_id != user.id and once_per_hour(request, f"interest:view:{user.id}:{listing_id}"):
        add_interest(db, user, listing.category, 1)
    return Response(status_code=204)

@router.post("/market", status_code=201)
def create_listing(payload: ListingInput, request: Request, user=Depends(current_user), db=Depends(db_session)):
    request.app.state.limiter.check("listings:" + str(user.id), limit=10)
    if moderation_status(payload.title + "\n" + payload.description) != "visible":
        raise HTTPException(422, "Anunțul necesită revizuire. Verifică textul înainte de publicare.")
    bind_media(db, payload.media_id, user.id, images_only=True)
    listing = Listing(seller_id=user.id, **payload.model_dump())
    db.add(listing)
    db.commit()
    return {"id": listing.id}

@router.delete("/market/{listing_id}")
def remove_listing(listing_id: int, user=Depends(current_user), db=Depends(db_session)):
    listing = db.scalar(select(Listing).where(Listing.id == listing_id, Listing.seller_id == user.id))
    if not listing:
        raise HTTPException(404, "Anunțul nu este disponibil.")
    listing.active = False
    db.commit()
    return {"status": "removed"}

@router.post("/payments/onboarding")
def seller_onboarding(user=Depends(current_user), db=Depends(db_session)):
    if payments_mode() == "simulare":
        return {"status": "ready"}
    key = payment_key()
    frontend = os.getenv("FRONTEND_URL", "http://127.0.0.1:5173/").rstrip("/") + "/#/comunitate"
    try:
        if not user.stripe_account_id:
            account = stripe.Account.create(type="express", country="RO", capabilities={"card_payments": {"requested": True}, "transfers": {"requested": True}}, metadata={"user_id": str(user.id)}, api_key=key, idempotency_key="seller-" + str(user.id))
            user.stripe_account_id = account.id
            db.commit()
        link = stripe.AccountLink.create(account=user.stripe_account_id, refresh_url=frontend, return_url=frontend, type="account_onboarding", api_key=key)
        return {"url": link.url}
    except stripe.StripeError:
        raise HTTPException(502, "Serviciul de plăți nu este disponibil momentan.")

@router.post("/market/{listing_id}/checkout")
def checkout(listing_id: int, user=Depends(current_user), db=Depends(db_session)):
    mode = payments_mode()
    if mode is None:
        payment_key()
    listing = db.get(Listing, listing_id)
    if not listing or not listing.active or blocked(db, user.id, listing.seller_id):
        raise HTTPException(404, "Anunțul nu este disponibil.")
    seller = db.get(User, listing.seller_id)
    if user.id == seller.id:
        raise HTTPException(400, "Nu îți poți cumpăra propriul anunț.")
    add_interest(db, user, listing.category, 4)
    if mode == "stripe" and not seller.stripe_account_id:
        raise HTTPException(400, "Vânzătorul nu și-a configurat încă plățile.")
    # This first version supports offers/services with multiple purchases, not stock reservation.
    order = Order(id=secrets.token_hex(20), buyer_id=user.id, seller_id=seller.id, listing_id=listing.id, amount_bani=listing.price_bani, fee_bani=fee_for(listing.price_bani))
    if mode == "simulare":
        order.checkout_id = "sim_" + secrets.token_hex(12)
        db.add(order)
        db.commit()
        return {"order_id": order.id, "simulated": True, "title": listing.title, "amount_bani": order.amount_bani, "fee_bani": order.fee_bani}
    key = payment_key()
    db.add(order)
    db.commit()
    frontend = os.getenv("FRONTEND_URL", "http://127.0.0.1:5173/").rstrip("/") + "/#/comunitate"
    try:
        checkout_session = stripe.checkout.Session.create(mode="payment", line_items=[{"price_data": {"currency": "ron", "product_data": {"name": listing.title}, "unit_amount": order.amount_bani}, "quantity": 1}], payment_intent_data={"application_fee_amount": order.fee_bani, "transfer_data": {"destination": seller.stripe_account_id}}, metadata={"order_id": order.id}, success_url=frontend, cancel_url=frontend, api_key=key, idempotency_key="checkout-" + order.id)
        order.checkout_id = checkout_session.id
        db.commit()
        return {"url": checkout_session.url, "order_id": order.id}
    except stripe.StripeError:
        order.status = "failed"
        db.commit()
        raise HTTPException(502, "Plata nu a putut fi inițiată.")

@router.get("/orders")
def orders(user=Depends(current_user), db=Depends(db_session)):
    rows = db.scalars(select(Order).where((Order.buyer_id == user.id) | (Order.seller_id == user.id))).all()
    result = []
    for row in rows:
        other = db.get(User, row.buyer_id if row.seller_id == user.id else row.seller_id)
        result.append({"id": row.id, "listing_id": row.listing_id, "title": db.get(Listing, row.listing_id).title, "amount_bani": row.amount_bani, "fee_bani": row.fee_bani,
                       "status": row.status, "is_seller": row.seller_id == user.id, "other_name": other.display_name if other else "",
                       "simulated": bool(row.checkout_id and row.checkout_id.startswith("sim_"))})
    return result

@router.post("/orders/{order_id}/simulate-payment")
def simulate_payment(order_id: str, user=Depends(current_user), db=Depends(db_session)):
    """Confirmă plata unei comenzi simulate. Fără bani reali; dezactivat în producție."""
    if payments_mode() != "simulare":
        raise HTTPException(503, "Plățile simulate nu sunt activate.")
    order = buyer_order(db, order_id, user.id)
    if not (order.checkout_id or "").startswith("sim_") or order.status != "created":
        raise HTTPException(400, "Comanda nu poate fi plătită.")
    mark_paid(db, order, "sim_pi_" + secrets.token_hex(12))
    db.commit()
    return {"status": order.status}

@router.post("/orders/{order_id}/cancel")
def cancel_order(order_id: str, user=Depends(current_user), db=Depends(db_session)):
    order = buyer_order(db, order_id, user.id)
    if order.status != "created":
        raise HTTPException(400, "Doar comenzile neplătite pot fi anulate.")
    order.status = "canceled"
    db.commit()
    return {"status": order.status}

@router.post("/orders/{order_id}/confirm")
def confirm_order(order_id: str, user=Depends(current_user), db=Depends(db_session)):
    """Verifică direct la Stripe dacă plata s-a încheiat (util local, fără webhook)."""
    order = buyer_order(db, order_id, user.id)
    if order.status != "created" or not order.checkout_id or order.checkout_id.startswith("sim_"):
        return {"status": order.status}
    key = payment_key()
    try:
        session = stripe.checkout.Session.retrieve(order.checkout_id, api_key=key)
    except stripe.StripeError:
        raise HTTPException(502, "Serviciul de plăți nu este disponibil momentan.")
    if session.get("payment_status") == "paid" and session.get("amount_total") == order.amount_bani and session.get("currency") == "ron":
        mark_paid(db, order, session.get("payment_intent"))
        db.commit()
    return {"status": order.status}

@router.post("/orders/{order_id}/refund-request")
def request_refund(order_id: str, user=Depends(current_user), db=Depends(db_session)):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.buyer_id == user.id))
    if not order or order.status != "paid":
        raise HTTPException(400, "Rambursarea nu poate fi cerută pentru această comandă.")
    order.status = "refund_requested"
    notify(db, order.seller_id, "Ai primit o cerere de rambursare.", "order", user.id)
    db.commit()
    return {"status": order.status}

@router.post("/orders/{order_id}/refund")
def refund(order_id: str, user=Depends(current_user), db=Depends(db_session)):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.seller_id == user.id))
    if not order or order.status not in ("paid", "refund_requested") or not order.payment_intent:
        raise HTTPException(400, "Rambursarea nu este disponibilă.")
    if order.payment_intent.startswith("sim_"):
        order.status = "refunded"
        notify(db, order.buyer_id, "Plata simulată ți-a fost rambursată.", "order", user.id)
        db.commit()
        return {"status": order.status}
    key = payment_key()
    try:
        result = stripe.Refund.create(payment_intent=order.payment_intent, reverse_transfer=True, refund_application_fee=True, api_key=key, idempotency_key="refund-" + order.id)
        order.status = "refunded" if result.status == "succeeded" else "refund_pending"
        db.commit()
        return {"status": order.status}
    except stripe.StripeError:
        raise HTTPException(502, "Rambursarea nu a putut fi efectuată.")

@router.post("/payments/webhook")
async def payment_webhook(request: Request, db=Depends(db_session)):
    secret = os.getenv("STRIPE_WEBHOOK_SECRET")
    if not secret:
        raise HTTPException(503, "Webhookul nu este configurat.")
    raw = await request.body()
    try:
        event = stripe.Webhook.construct_event(raw, request.headers.get("stripe-signature", ""), secret)
    except (ValueError, stripe.SignatureVerificationError):
        raise HTTPException(400, "Semnătură invalidă.")
    if event.get("livemode"):
        raise HTTPException(400, "Sunt acceptate doar evenimente de test.")
    if db.get(StripeEvent, event.id):
        return {"received": True}
    obj = event.data.object
    if event.type in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
        order = db.get(Order, obj.get("metadata", {}).get("order_id", ""))
        if not order or order.checkout_id != obj.id or order.amount_bani != obj.get("amount_total") or obj.get("currency") != "ron":
            raise HTTPException(400, "Datele plății nu corespund comenzii.")
        if obj.get("payment_status") == "paid" and order.status == "created":
            mark_paid(db, order, obj.get("payment_intent"))
    if event.type == "charge.refunded":
        order = db.scalar(select(Order).where(Order.payment_intent == obj.get("payment_intent")))
        if order and obj.get("amount_refunded", 0) >= order.amount_bani:
            order.status = "refunded"
    db.add(StripeEvent(id=event.id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
    return {"received": True}
