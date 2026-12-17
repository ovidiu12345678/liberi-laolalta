import email
import email.policy
import hashlib
import hmac
import io
import json
from datetime import date
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
import pytest
from PIL import Image
from fastapi.testclient import TestClient
from sqlalchemy import select
from app.database import Base, make_engine
from app.main import create_app
from app.models import Order, User

PASSWORD = "un-test-local-cu-parola-lunga!"

@pytest.fixture
def client(tmp_path, monkeypatch):
    for key in ("OPENAI_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "SMTP_HOST", "MODERATION_BLOCK_TERMS", "PAYMENTS_MODE", "ENVIRONMENT", "PLATFORM_FEE_BPS"):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("AI_MODERATION_ENABLED", "false")
    monkeypatch.setenv("EMAIL_DELIVERY", "file")
    # Implicit SQLite; cu TEST_DATABASE_URL testele rulează pe alt server (de ex. MySQL), pe o bază goală.
    url = os.getenv("TEST_DATABASE_URL") or "sqlite:///" + (tmp_path / "test.db").as_posix()
    if os.getenv("TEST_DATABASE_URL"):
        engine = make_engine(url); Base.metadata.drop_all(engine); engine.dispose()
    app = create_app(url, "test-secret-with-more-than-thirty-two-characters", tmp_path)
    with TestClient(app) as test_client:
        yield test_client

def sent_emails(client, address):
    """Mesajele salvate local (EMAIL_DELIVERY=file) pentru o adresă, cele mai noi la final."""
    folder = client.app.state.outbox_dir
    files = sorted(folder.glob("*.eml"), key=lambda path: path.stat().st_mtime_ns) if folder.exists() else []
    messages = [email.message_from_bytes(path.read_bytes(), policy=email.policy.default) for path in files]
    return [message for message in messages if message["To"] == address]

def latest_code(client, address):
    return re.match(r"\d{6}", sent_emails(client, address)[-1]["Subject"]).group()

def register(client, name, verify=True):
    address = name + "@example.com"
    response = client.post("/api/v1/auth/register", json={"username": name, "display_name": name.title(), "email": address, "password": PASSWORD})
    assert response.status_code == 201, response.text
    result = response.json()
    headers = {"Authorization": "Bearer " + result["access_token"]}
    if verify:
        assert client.post("/api/v1/auth/verify-email", headers=headers, json={"code": latest_code(client, address)}).status_code == 200
        result["user"]["email_verified"] = True
    return result["user"], headers

def befriend(client, a, ah, b, bh):
    assert client.post(f"/api/v1/friends/{b['id']}", headers=ah).status_code == 201
    assert client.post(f"/api/v1/friends/{a['id']}/accept", headers=bh).status_code == 200

def post(client, headers, visibility="friends", **extra):
    response = client.post("/api/v1/posts", headers=headers, json={"body": "Un mesaj cu diacritice: prietenie și încredere 😊", "visibility": visibility, **extra})
    assert response.status_code == 201, response.text
    return response.json()

def picture():
    output = io.BytesIO()
    Image.new("RGB", (40, 30), (100, 160, 90)).save(output, format="PNG")
    return output.getvalue()

def upload(client, headers, name="poza.png", data=None):
    response = client.post("/api/v1/media", headers=headers, files={"file": (name, data if data is not None else picture())})
    assert response.status_code == 201, response.text
    return response.json()

@pytest.mark.parametrize("visibility,anonymous,stranger,friend", [("public", True, True, True), ("friends", False, False, True), ("private", False, False, False)])
def test_visibility_shared_between_feed_direct_link_and_media(client, visibility, anonymous, stranger, friend):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    c, ch = register(client, "carla")
    befriend(client, a, ah, b, bh)
    media = upload(client, ah)
    item = post(client, ah, visibility, media_id=media["id"])
    for headers, expected in (({}, anonymous), (ah, True), (bh, friend), (ch, stranger)):
        assert (client.get(f"/api/v1/posts/{item['id']}", headers=headers).status_code == 200) == expected
        assert (item["id"] in [p["id"] for p in client.get("/api/v1/posts", headers=headers).json()]) == expected
        assert (client.get(f"/api/v1/media/{media['id']}", headers=headers).status_code == 200) == expected

@pytest.mark.parametrize("direction", ["author", "reader"])
def test_block_wins_over_public_and_friendship_and_hides_profile(client, direction):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    befriend(client, a, ah, b, bh)
    item = post(client, ah, "public")
    blocker, target = (ah, b) if direction == "author" else (bh, a)
    assert client.post(f"/api/v1/blocks/{target['id']}", headers=blocker).status_code == 204
    assert client.get(f"/api/v1/posts/{item['id']}", headers=bh).status_code == 404
    assert client.get("/api/v1/posts", headers=bh).json() == []
    assert client.get(f"/api/v1/users/{a['id']}", headers=bh).status_code == 404
    assert client.get("/api/v1/friends", headers=ah).json() == []
    assert client.post(f"/api/v1/friends/{a['id']}", headers=bh).status_code == 404
    assert client.delete(f"/api/v1/blocks/{target['id']}", headers=blocker).status_code == 204
    assert client.get("/api/v1/friends", headers=ah).json() == []  # no accidental friendship restore

def test_pending_friend_cannot_read_and_cannot_accept_own_request(client):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    item = post(client, ah)
    assert client.post(f"/api/v1/friends/{b['id']}", headers=ah).status_code == 201
    assert client.get(f"/api/v1/posts/{item['id']}", headers=bh).status_code == 404
    assert client.post(f"/api/v1/friends/{b['id']}/accept", headers=ah).status_code == 404
    assert client.post(f"/api/v1/friends/{a['id']}/accept", headers=bh).status_code == 200
    assert client.get(f"/api/v1/posts/{item['id']}", headers=bh).status_code == 200

def test_sessions_and_sensitive_fields_and_owner_only_mutation(client):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    item = post(client, ah, "private")
    public = client.get(f"/api/v1/users/{a['id']}", headers=bh).json()
    assert "password_hash" not in public and "email" not in public and "is_admin" not in public
    assert client.patch(f"/api/v1/posts/{item['id']}", headers=bh, json={"visibility": "public"}).status_code == 404
    assert client.delete(f"/api/v1/posts/{item['id']}", headers=bh).status_code == 404
    assert client.patch("/api/v1/me", headers=ah, json={"display_name": "Ana", "bio": "", "theme": "cer", "is_admin": True}).status_code == 422
    assert client.post("/api/v1/auth/logout", headers=ah).status_code == 204
    assert client.get("/api/v1/me", headers=ah).status_code == 401
    assert client.get("/api/v1/me", headers={"Authorization": "Bearer fake"}).status_code == 401
    assert client.post("/api/v1/posts", json={"body": "x", "visibility": "public"}).status_code == 401

def test_private_posts_do_not_consume_public_feed_pagination(client):
    a, ah = register(client, "ana")
    public = post(client, ah, "public")
    for _ in range(5):
        post(client, ah, "private")
    assert [p["id"] for p in client.get("/api/v1/posts?limit=1").json()] == [public["id"]]
    assert client.post("/api/v1/posts", headers=ah, json={"body": "   ", "visibility": "public"}).status_code == 422
    assert client.get("/api/v1/posts?limit=999").status_code == 422

def test_chat_unicode_attachment_persistence_authorization_and_block(client):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    c, ch = register(client, "carla")
    befriend(client, a, ah, b, bh)
    media = upload(client, ah, "detalii.txt", "Fișier privat: bună!".encode())
    with client.websocket_connect("/api/v1/chat/ws", headers={"origin": "http://127.0.0.1:5173"}) as wa, client.websocket_connect("/api/v1/chat/ws", headers={"origin": "http://127.0.0.1:5173"}) as wb:
        wa.send_json({"token": ah["Authorization"][7:]}); assert wa.receive_json()["type"] == "ready"
        wb.send_json({"token": bh["Authorization"][7:]}); assert wb.receive_json()["type"] == "ready"
        payload = {"recipient_id": b["id"], "body": "Salut 😊 ❤️ Și un fișier.", "media_id": media["id"], "client_id": "message-local-1"}
        wa.send_json(payload)
        sent = wa.receive_json(); received = wb.receive_json()
        assert sent["message"]["id"] == received["message"]["id"]
        assert "😊" in received["message"]["body"]
        assert received["message"]["attachment"]["name"] == "detalii.txt"
        # Retrying the same client ID never duplicates the message or attachment.
        wa.send_json(payload); assert wa.receive_json()["message"]["id"] == sent["message"]["id"]
        assert len(client.get(f"/api/v1/chat/{a['id']}/messages", headers=bh).json()) == 1
        assert client.get(f"/api/v1/media/{media['id']}", headers=bh).status_code == 200
        assert client.get(f"/api/v1/media/{media['id']}", headers=ch).status_code == 404
        assert client.get(f"/api/v1/media/{media['id']}").status_code == 404
        assert client.get(f"/api/v1/chat/{a['id']}/messages", headers=ch).status_code == 404
        assert client.post(f"/api/v1/blocks/{a['id']}", headers=bh).status_code == 204
        wa.send_json({"recipient_id": b["id"], "body": "După blocare", "client_id": "message-local-2"})
        assert wa.receive_json()["type"] == "error"
        assert client.get(f"/api/v1/media/{media['id']}", headers=bh).status_code == 404
        assert client.get(f"/api/v1/chat/{a['id']}/messages", headers=bh).status_code == 404

def test_file_validation_and_attachment_cannot_be_republished(client):
    a, ah = register(client, "ana")
    assert client.post("/api/v1/media", headers=ah, files={"file": ("bad.html", b"<script>alert(1)</script>")}).status_code == 400
    assert client.post("/api/v1/media", headers=ah, files={"file": ("fake.png", b"not an image")}).status_code == 400
    media = upload(client, ah)
    post(client, ah, "private", media_id=media["id"])
    assert client.post("/api/v1/posts", headers=ah, json={"body": "Another", "visibility": "public", "media_id": media["id"]}).status_code == 409

def test_reset_is_one_time_and_revokes_sessions(client):
    a, ah = register(client, "ana")
    known = client.post("/api/v1/auth/forgot-password", json={"email": "ana@example.com"})
    unknown = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@example.com"})
    assert known.json() == unknown.json()
    content = sent_emails(client, "ana@example.com")[-1].get_body(preferencelist=("plain",)).get_content()
    token = re.search(r"token=([\w-]+)", content).group(1)
    new_password = "parola-noua-destul-de-lunga!"
    assert client.post("/api/v1/auth/reset-password", json={"token": token, "password": new_password}).status_code == 200
    assert client.post("/api/v1/auth/reset-password", json={"token": token, "password": new_password}).status_code == 400
    assert client.get("/api/v1/me", headers=ah).status_code == 401
    assert client.post("/api/v1/auth/login", json={"username": "ana", "password": PASSWORD}).status_code == 401
    assert client.post("/api/v1/auth/login", json={"username": "ana", "password": new_password}).status_code == 200

def test_notifications_private_and_moderation_authorized(client, monkeypatch):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    client.post(f"/api/v1/friends/{b['id']}", headers=ah)
    notices = client.get("/api/v1/notifications", headers=bh).json()
    assert notices and client.post(f"/api/v1/notifications/{notices[0]['id']}/read", headers=ah).status_code == 404
    monkeypatch.setenv("MODERATION_BLOCK_TERMS", "termen-test")
    item = post(client, ah, "public", body="text cu termen-test")
    assert item["moderation_status"] == "pending"
    assert client.get(f"/api/v1/posts/{item['id']}", headers=bh).status_code == 404
    assert client.get("/api/v1/moderation", headers=ah).status_code == 403
    with client.app.state.session_factory() as db:
        db.get(User, b["id"]).is_admin = True; db.commit()
    assert len(client.get("/api/v1/moderation", headers=bh).json()) == 1
    assert client.post(f"/api/v1/moderation/{item['id']}", headers=bh, json={"visible": True}).status_code == 200
    assert client.get(f"/api/v1/posts/{item['id']}").status_code == 200

def test_market_owner_controls_and_payment_disabled(client):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    response = client.post("/api/v1/market", headers=ah, json={"title": "Carte frumoasă", "description": "O carte în stare bună.", "price_bani": 1250})
    assert response.status_code == 201, response.text
    item = response.json()
    assert client.get("/api/v1/market", headers=bh).json()[0]["price_bani"] == 1250
    assert client.delete(f"/api/v1/market/{item['id']}", headers=bh).status_code == 404
    assert client.post(f"/api/v1/market/{item['id']}/checkout", headers=bh).status_code == 503
    assert client.post("/api/v1/payments/webhook", content=b"{}").status_code == 503

def test_rate_limit_and_cors(client):
    for _ in range(10):
        assert client.post("/api/v1/auth/login", json={"username": "nobody", "password": "wrong"}).status_code == 401
    assert client.post("/api/v1/auth/login", json={"username": "nobody", "password": "wrong"}).status_code == 429
    response = client.options("/api/v1/me", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert response.status_code == 400 and response.headers.get("access-control-allow-origin") is None


def test_user_can_pick_any_platform_theme(client):
    _, ah = register(client, "ana")
    for theme in ("dark-violet", "craciun", "toamna", "lavanda"):
        response = client.patch("/api/v1/me", headers=ah, json={"display_name": "Ana", "bio": "", "theme": theme})
        assert response.status_code == 200 and response.json()["theme"] == theme
    assert client.patch("/api/v1/me", headers=ah, json={"display_name": "Ana", "bio": "", "theme": "inexistenta"}).status_code == 422
    assert client.get("/api/v1/me", headers=ah).json()["theme"] == "lavanda"


def test_chat_rest_send_conversations_and_unread(client):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    c, ch = register(client, "carla")
    befriend(client, a, ah, b, bh)
    sent = client.post(f"/api/v1/chat/{b['id']}/messages", headers=ah, json={"body": " Salut, Bogdan! ", "client_id": "rest-message-1"})
    assert sent.status_code == 201 and sent.json()["body"] == "Salut, Bogdan!"
    # Retrimiterea aceluiași client_id nu dublează mesajul.
    assert client.post(f"/api/v1/chat/{b['id']}/messages", headers=ah, json={"body": "Salut, Bogdan!", "client_id": "rest-message-1"}).json()["id"] == sent.json()["id"]
    client.post(f"/api/v1/chat/{b['id']}/messages", headers=ah, json={"body": "Ce mai faci?", "client_id": "rest-message-2"})
    assert client.get("/api/v1/chat/unread", headers=bh).json() == {"total": 2}
    assert client.get("/api/v1/chat/unread", headers=ah).json() == {"total": 0}
    conversation = client.get("/api/v1/chat/conversations", headers=bh).json()[0]
    assert conversation["user"]["id"] == a["id"] and conversation["unread"] == 2
    assert conversation["last_message"]["body"] == "Ce mai faci?" and conversation["last_message"]["from_me"] is False
    assert client.post(f"/api/v1/chat/{a['id']}/read", headers=bh).status_code == 204
    assert client.get("/api/v1/chat/unread", headers=bh).json() == {"total": 0}
    # Fără prietenie sau după blocare nu se poate scrie.
    assert client.post(f"/api/v1/chat/{a['id']}/messages", headers=ch, json={"body": "Hei", "client_id": "rest-message-3"}).status_code == 403
    assert client.post(f"/api/v1/chat/{b['id']}/messages", headers=ah, json={"body": "", "client_id": "rest-message-4"}).status_code == 422
    assert client.post(f"/api/v1/blocks/{a['id']}", headers=bh).status_code == 204
    assert client.post(f"/api/v1/chat/{b['id']}/messages", headers=ah, json={"body": "După blocare", "client_id": "rest-message-5"}).status_code == 403
    assert client.get("/api/v1/chat/conversations", headers=ah).json() == []


def test_simulated_payments_full_flow(client, monkeypatch):
    monkeypatch.setenv("PAYMENTS_MODE", "simulare")
    monkeypatch.setenv("PLATFORM_FEE_BPS", "500")
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    c, ch = register(client, "carla")
    assert client.get("/api/v1/capabilities").json()["payments_mode"] == "simulare"
    item = client.post("/api/v1/market", headers=ah, json={"title": "Ie cusută", "description": "Cusută manual, mărimea M.", "price_bani": 25000}).json()
    assert client.get("/api/v1/market", headers=bh).json()[0]["can_pay"] is True
    assert client.post(f"/api/v1/market/{item['id']}/checkout", headers=ah).status_code == 400
    order = client.post(f"/api/v1/market/{item['id']}/checkout", headers=bh).json()
    assert order["simulated"] is True and order["amount_bani"] == 25000 and order["fee_bani"] == 1250
    # Numai cumpărătorul poate confirma plata.
    assert client.post(f"/api/v1/orders/{order['order_id']}/simulate-payment", headers=ch).status_code == 404
    assert client.post(f"/api/v1/orders/{order['order_id']}/simulate-payment", headers=ah).status_code == 404
    assert client.post(f"/api/v1/orders/{order['order_id']}/simulate-payment", headers=bh).json() == {"status": "paid"}
    assert client.post(f"/api/v1/orders/{order['order_id']}/simulate-payment", headers=bh).status_code == 400
    seller_view = client.get("/api/v1/orders", headers=ah).json()[0]
    assert seller_view["is_seller"] and seller_view["status"] == "paid" and seller_view["other_name"] == "Bogdan" and seller_view["simulated"]
    assert any("comandă plătită" in item["text"] for item in client.get("/api/v1/notifications", headers=ah).json())
    assert client.post(f"/api/v1/orders/{order['order_id']}/refund-request", headers=bh).json() == {"status": "refund_requested"}
    assert client.post(f"/api/v1/orders/{order['order_id']}/refund", headers=bh).status_code == 400
    assert client.post(f"/api/v1/orders/{order['order_id']}/refund", headers=ah).json() == {"status": "refunded"}
    # O comandă neplătită poate fi anulată.
    second = client.post(f"/api/v1/market/{item['id']}/checkout", headers=bh).json()
    assert client.post(f"/api/v1/orders/{second['order_id']}/cancel", headers=bh).json() == {"status": "canceled"}
    assert client.post(f"/api/v1/orders/{second['order_id']}/simulate-payment", headers=bh).status_code == 400


def test_simulated_payments_are_disabled_in_production(client, monkeypatch):
    monkeypatch.setenv("PAYMENTS_MODE", "simulare")
    monkeypatch.setenv("ENVIRONMENT", "production")
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    item = client.post("/api/v1/market", headers=ah, json={"title": "Carte", "description": "O carte bună de citit.", "price_bani": 1000}).json()
    assert client.get("/api/v1/capabilities").json()["payments"] is False
    assert client.post(f"/api/v1/market/{item['id']}/checkout", headers=bh).status_code == 503

def test_profile_details_cover_and_contact_visibility(client):
    response = client.post("/api/v1/auth/register", json={"username": "ana", "display_name": "Ana", "email": "ana@example.com", "password": PASSWORD,
                                                          "birth_date": "1995-03-12", "city": "  Cluj-Napoca ", "country": "România"})
    assert response.status_code == 201, response.text
    a, ah = response.json()["user"], {"Authorization": "Bearer " + response.json()["access_token"]}
    assert client.post("/api/v1/auth/verify-email", headers=ah, json={"code": latest_code(client, "ana@example.com")}).status_code == 200
    assert (a["birth_date"], a["city"], a["country"], a["contact_visibility"]) == ("1995-03-12", "Cluj-Napoca", "România", "friends")
    b, bh = register(client, "bogdan")
    c, ch = register(client, "cristi")
    befriend(client, a, ah, b, bh)

    cover = upload(client, ah)
    changes = {"cover_id": cover["id"], "education": "Universitatea Babeș-Bolyai, Informatică", "occupation": "Programatoare",
               "phone": "+40 712 345 678", "contact_email": "ana.contact@example.com", "website": "ana.ro"}
    updated = client.patch("/api/v1/me", headers=ah, json=changes)
    assert updated.status_code == 200, updated.text
    assert updated.json()["website"] == "https://ana.ro" and updated.json()["theme"] == "padure" and updated.json()["display_name"] == "Ana"

    friend_view = client.get(f"/api/v1/users/{a['id']}", headers=bh).json()
    stranger_view = client.get(f"/api/v1/users/{a['id']}", headers=ch).json()
    assert friend_view["phone"] == "+40 712 345 678" and friend_view["birth_date"] == "1995-03-12" and friend_view["contact_visible"]
    assert stranger_view["phone"] == "" and stranger_view["birth_date"] is None and not stranger_view["contact_visible"]
    assert stranger_view["education"].startswith("Universitatea") and stranger_view["city"] == "Cluj-Napoca"
    assert "contact_visibility" not in stranger_view and "email" not in stranger_view
    assert client.get(f"/api/v1/media/{cover['id']}", headers=ch).status_code == 200

    assert client.patch("/api/v1/me", headers=ah, json={"contact_visibility": "public"}).status_code == 200
    assert client.get(f"/api/v1/users/{a['id']}", headers=ch).json()["contact_email"] == "ana.contact@example.com"
    assert client.patch("/api/v1/me", headers=ah, json={"contact_visibility": "private"}).status_code == 200
    assert client.get(f"/api/v1/users/{a['id']}", headers=bh).json()["phone"] == ""

    for bad in ({"website": "javascript:alert(1)"}, {"phone": "sună-mă"}, {"contact_email": "nu-e-email"}, {"birth_date": "2020-01-01"},
                {"display_name": None}, {"cover_id": "inexistent"}):
        assert client.patch("/api/v1/me", headers=ah, json=bad).status_code in (400, 422), bad
    too_young = client.post("/api/v1/auth/register", json={"username": "copil", "display_name": "Copil", "password": PASSWORD, "birth_date": "2022-05-05"})
    assert too_young.status_code == 422

def test_new_columns_are_added_to_existing_tables(tmp_path):
    from sqlalchemy import create_engine, inspect, text
    from app.database import add_missing_columns
    engine = create_engine("sqlite:///" + (tmp_path / "old.db").as_posix())
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE users (id INTEGER PRIMARY KEY, username VARCHAR(30), display_name VARCHAR(60), password_hash VARCHAR(255), bio VARCHAR(500), theme VARCHAR(20), email VARCHAR(254), avatar_id VARCHAR(64), is_admin BOOLEAN, stripe_account_id VARCHAR(80))"))
        connection.execute(text("INSERT INTO users (id, username, display_name, password_hash, bio, theme, is_admin) VALUES (1, 'vechi', 'Vechi', 'x', '', 'padure', 0)"))
    add_missing_columns(engine)
    add_missing_columns(engine)  # a doua rulare nu schimbă nimic
    names = {column["name"] for column in inspect(engine).get_columns("users")}
    assert {"cover_id", "birth_date", "city", "phone", "contact_visibility"} <= names
    with engine.connect() as connection:
        assert connection.execute(text("SELECT contact_visibility, city FROM users")).one() == ("friends", "")

def connect(client, headers):
    socket = client.websocket_connect("/api/v1/chat/ws", headers={"origin": "http://127.0.0.1:5173"})
    ws = socket.__enter__()
    ws.send_json({"token": headers["Authorization"][7:]})
    assert ws.receive_json()["type"] == "ready"
    return socket, ws

def receive_until(ws, kind):
    for _ in range(20):
        event = ws.receive_json()
        if event["type"] == kind:
            return event
    raise AssertionError("nu a sosit " + kind)

def test_video_posts_and_signed_links(client):
    a, ah = register(client, "ana")
    c, ch = register(client, "carla")
    mp4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 2000
    video = upload(client, ah, "vacanta.mp4", mp4)
    assert video["mime"] == "video/mp4"
    assert client.post("/api/v1/media", headers=ah, files={"file": ("fals.mp4", b"nu e video deloc")}).status_code == 400
    assert client.post("/api/v1/media", headers=ah, files={"file": ("fals.webm", mp4)}).status_code == 400
    item = post(client, ah, "friends", media_id=video["id"])
    assert item["attachment"]["mime"] == "video/mp4"
    assert client.get(f"/api/v1/media/{video['id']}/link", headers=ch).status_code == 404
    link = client.get(f"/api/v1/media/{video['id']}/link", headers=ah).json()
    streamed = client.get("/api/v1" + link["path"], headers={"Range": "bytes=0-15"})
    assert streamed.status_code == 206 and streamed.content == mp4[:16]
    assert client.get(f"/api/v1/media/{video['id']}?sig=fals").status_code == 404
    other = upload(client, ah, "alt.mp4", mp4)
    assert client.get(f"/api/v1/media/{other['id']}?" + link["path"].split("?")[1]).status_code == 404

def test_calls_are_relayed_only_between_friends(client):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    c, ch = register(client, "carla")
    befriend(client, a, ah, b, bh)
    sa, wa = connect(client, ah)
    sb, wb = connect(client, bh)
    try:
        wa.send_json({"type": "call", "to": b["id"], "signal": {"kind": "invite", "call_id": "x1", "media": "video"}})
        event = receive_until(wb, "call")
        assert event["from"]["id"] == a["id"] and event["signal"]["kind"] == "invite"
        wb.send_json({"type": "call", "to": a["id"], "signal": {"kind": "answer", "sdp": "v=0", "call_id": "x1"}})
        assert receive_until(wa, "call")["signal"]["sdp"] == "v=0"
        wa.send_json({"type": "call", "to": c["id"], "signal": {"kind": "invite", "call_id": "x2"}})
        assert receive_until(wa, "error")["detail"] == "Poți apela doar prietenii."
        wa.send_json({"type": "call", "to": b["id"], "signal": {"kind": "hack"}})
        assert receive_until(wa, "error")["type"] == "error"
    finally:
        sa.__exit__(None, None, None); sb.__exit__(None, None, None)
    # Prietenul deconectat: apelantul află imediat, iar celălalt primește notificare.
    sa, wa = connect(client, ah)
    try:
        wa.send_json({"type": "call", "to": b["id"], "signal": {"kind": "invite", "call_id": "x3"}})
        assert receive_until(wa, "call")["signal"]["kind"] == "unavailable"
    finally:
        sa.__exit__(None, None, None)
    assert any("sune" in item["text"] for item in client.get("/api/v1/notifications", headers=bh).json())

def test_live_with_viewers_comments_and_games(client):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    c, ch = register(client, "carla")
    befriend(client, a, ah, b, bh)
    assert client.get("/api/v1/rtc/config", headers=ah).json()["iceServers"][0]["urls"]
    sa, wa = connect(client, ah)
    sb, wb = connect(client, bh)
    sc, wc = connect(client, ch)
    try:
        live = client.post("/api/v1/live", headers=ah, json={"title": "Seară de povești", "visibility": "friends"}).json()
        assert receive_until(wb, "live-started")["live"]["id"] == live["id"]
        assert [item["id"] for item in client.get("/api/v1/live", headers=bh).json()] == [live["id"]]
        assert client.get("/api/v1/live", headers=ch).json() == []
        wc.send_json({"type": "live-join", "live_id": live["id"]})
        assert receive_until(wc, "error")["detail"] == "Nu ai acces la acest live."

        wa.send_json({"type": "live-join", "live_id": live["id"]}); receive_until(wa, "live-state")
        wb.send_json({"type": "live-join", "live_id": live["id"]})
        assert receive_until(wb, "live-state")["live"]["title"] == "Seară de povești"
        assert receive_until(wa, "live-joined")["viewer"]["id"] == b["id"]
        wb.send_json({"type": "live-signal", "live_id": live["id"], "to": a["id"], "signal": {"kind": "want", "pub": a["id"]}})
        assert receive_until(wa, "live-signal")["signal"]["kind"] == "want"
        wa.send_json({"type": "live-signal", "live_id": live["id"], "to": b["id"], "signal": {"kind": "offer", "sdp": "v=0", "pub": a["id"]}})
        assert receive_until(wb, "live-signal")["from"] == a["id"]
        wa.send_json({"type": "live-signal", "live_id": live["id"], "to": c["id"], "signal": {"kind": "offer", "sdp": "v=0", "pub": a["id"]}})

        # Invitat pe scenă: Bogdan cere, gazda acceptă, apoi și el își poate trimite imaginea.
        wb.send_json({"type": "live-signal", "live_id": live["id"], "to": a["id"], "signal": {"kind": "offer", "sdp": "v=0", "pub": b["id"]}})
        wb.send_json({"type": "live-stage", "live_id": live["id"], "action": "request"})
        assert receive_until(wa, "live-request")["viewer"]["id"] == b["id"]
        assert [user["id"] for user in receive_until(wa, "live-stage")["requests"]] == [b["id"]]
        wb.send_json({"type": "live-stage", "live_id": live["id"], "action": "accept", "user_id": b["id"]})
        assert receive_until(wb, "error")["detail"] == "Acțiune necunoscută."
        wa.send_json({"type": "live-stage", "live_id": live["id"], "action": "accept", "user_id": b["id"]})
        stage = receive_until(wb, "live-stage")
        while stage["requests"]:
            stage = receive_until(wb, "live-stage")
        assert [user["id"] for user in stage["guests"]] == [b["id"]]
        wa.send_json({"type": "live-signal", "live_id": live["id"], "to": b["id"], "signal": {"kind": "want", "pub": b["id"]}})
        assert receive_until(wb, "live-signal")["signal"] == {"kind": "want", "pub": b["id"]}
        wb.send_json({"type": "live-signal", "live_id": live["id"], "to": a["id"], "signal": {"kind": "offer", "sdp": "v=1", "pub": b["id"]}})
        assert receive_until(wa, "live-signal")["signal"]["sdp"] == "v=1"   # semnalul de dinainte de acceptare nu a trecut
        wb.send_json({"type": "live-stage", "live_id": live["id"], "action": "leave"})
        assert receive_until(wa, "live-stage")["guests"] == []

        from app.live import RIDDLES
        wa.send_json({"type": "live-game", "live_id": live["id"], "action": "riddle"})
        question = receive_until(wb, "live-game")["game"]["question"]
        answer = next(accepted for text, accepted in RIDDLES if text == question)[0]
        wb.send_json({"type": "live-comment", "live_id": live["id"], "body": "Cred că e " + answer.upper() + "!"})
        assert receive_until(wb, "live-comment")["comment"]["user"]["id"] == b["id"]
        solved = receive_until(wb, "live-game")["game"]
        assert solved["status"] == "solved" and solved["winner"]["id"] == b["id"] and "answer" in solved
        assert receive_until(wb, "live-scores")["scores"] == [{"id": b["id"], "name": "Bogdan", "points": 1}]

        wa.send_json({"type": "live-game", "live_id": live["id"], "action": "poll", "question": "Sarmale sau mici?", "options": ["Sarmale", "Mici"]})
        receive_until(wb, "live-game")
        wb.send_json({"type": "live-vote", "live_id": live["id"], "option": 1})
        assert receive_until(wb, "live-game")["game"]["counts"] == [0, 1]
        wb.send_json({"type": "live-game", "live_id": live["id"], "action": "wheel"})
        assert receive_until(wb, "error")["detail"] == "Doar gazda pornește jocurile."
        wa.send_json({"type": "live-game", "live_id": live["id"], "action": "wheel"})
        assert receive_until(wb, "live-game")["game"]["winner"]["id"] == b["id"]
        wb.send_json({"type": "live-react", "live_id": live["id"], "emoji": "🌸"})
        assert receive_until(wb, "live-react")["emoji"] == "🌸"

        assert client.post(f"/api/v1/live/{live['id']}/end", headers=bh).status_code == 404
        assert client.post(f"/api/v1/live/{live['id']}/end", headers=ah).status_code == 204
        assert receive_until(wb, "live-ended")["live_id"] == live["id"]
        assert client.get("/api/v1/live", headers=bh).json() == []
    finally:
        for socket in (sa, sb, sc):
            socket.__exit__(None, None, None)

def test_riddle_answers_ignore_diacritics_and_case():
    from app.live import riddle_solved
    assert riddle_solved("E un FIERĂSTRĂU!!", ["fierastrau"])
    assert riddle_solved("ceasul, sigur", ["ceas", "ceasul"])
    assert not riddle_solved("acasă", ["ac", "acul"])


def test_email_code_is_required_before_using_the_platform(client):
    user, headers = register(client, "dana", verify=False)
    assert user["email_verified"] is False
    welcome = sent_emails(client, "dana@example.com")[-1]
    html = welcome.get_body(preferencelist=("html",)).get_content()
    assert "Confirmă adresa de e-mail" in html and welcome.get_body(preferencelist=("plain",)) is not None
    assert client.get("/api/v1/me", headers=headers).json()["email_verified"] is False
    assert client.post("/api/v1/posts", headers=headers, json={"body": "Salut", "visibility": "public"}).status_code == 403
    with pytest.raises(Exception):
        with client.websocket_connect("/api/v1/chat/ws", headers={"origin": "http://127.0.0.1:5173"}) as ws:
            ws.send_json({"token": headers["Authorization"][7:]})
            ws.receive_json()
    code = latest_code(client, "dana@example.com")
    wrong = "000000" if code != "000000" else "111111"
    assert "Mai ai 4" in client.post("/api/v1/auth/verify-email", headers=headers, json={"code": wrong}).json()["detail"]
    assert client.post("/api/v1/auth/resend-code", headers=headers).status_code == 200
    fresh = latest_code(client, "dana@example.com")
    if fresh != code:  # codul vechi nu mai e valabil după retrimitere
        assert client.post("/api/v1/auth/verify-email", headers=headers, json={"code": code}).status_code == 400
    assert client.post("/api/v1/auth/verify-email", headers=headers, json={"code": latest_code(client, "dana@example.com")}).status_code == 200
    assert client.get("/api/v1/me", headers=headers).json()["email_verified"] is True
    assert client.post("/api/v1/posts", headers=headers, json={"body": "Salut", "visibility": "public"}).status_code == 201
    assert "Bun venit" in sent_emails(client, "dana@example.com")[-1]["Subject"]

def test_reset_email_is_html_with_link(client):
    register(client, "ana")
    client.post("/api/v1/auth/forgot-password", json={"email": "ana@example.com"})
    message = sent_emails(client, "ana@example.com")[-1]
    html = message.get_body(preferencelist=("html",)).get_content()
    assert "Alege o parolă nouă" in html and "#/reset?token=" in html

def make_listing(client, headers, title="Ie cusută manual", category="artizanat"):
    response = client.post("/api/v1/market", headers=headers, json={"title": title, "description": "Lucrată în casă, mărimea M.", "price_bani": 25000, "category": category})
    assert response.status_code == 201, response.text
    return response.json()["id"]

def test_promotions_target_the_right_people_and_respect_privacy(client):
    seller, sh = register(client, "vanzator")
    ana, ah = register(client, "ana")       # 30 de ani, Cluj, femeie, profesoară, interesată de artizanat
    bob, bh = register(client, "bogdan")    # 30 de ani, Iași, bărbat
    tina, th = register(client, "tina")     # 16 ani: minoră, fără reclame personalizate
    dan, dh = register(client, "dan")       # Cluj, dar a oprit personalizarea
    client.patch("/api/v1/me", headers=ah, json={"birth_date": "1996-04-02", "city": "Cluj-Napoca", "gender": "f", "occupation": "Profesoară de istorie"})
    client.patch("/api/v1/me", headers=bh, json={"birth_date": "1996-04-02", "city": "Iași", "gender": "m", "occupation": "Inginer"})
    client.patch("/api/v1/me", headers=th, json={"birth_date": f"{date.today().year - 16}-01-01", "city": "Cluj-Napoca", "gender": "f"})
    client.patch("/api/v1/me", headers=dh, json={"birth_date": "1990-01-01", "city": "Cluj-Napoca", "gender": "f", "occupation": "Profesoară", "personalized_ads": False})

    ie = make_listing(client, sh)
    other = make_listing(client, sh, "Bicicletă de oraș", "sport")
    third = make_listing(client, sh, "Lampă veche", "casa")
    caps = client.get("/api/v1/capabilities").json()
    assert any(item["id"] == "artizanat" for item in caps["categories"])

    # Interesele vin din ce face omul: Ana deschide anunțuri de artizanat și caută pe categorie.
    client.post(f"/api/v1/market/{ie}/view", headers=ah)
    client.post(f"/api/v1/market/{ie}/view", headers=ah)  # aceeași oră: nu se numără de două ori
    assert [item["id"] for item in client.get("/api/v1/market?category=artizanat", headers=ah).json()] == [ie]
    interests = client.get("/api/v1/me/interests", headers=ah).json()
    assert interests[0]["category"] == "artizanat" and interests[0]["level"] == 100
    client.post(f"/api/v1/market/{ie}/view", headers=dh)
    assert client.get("/api/v1/me/interests", headers=dh).json() == []  # personalizarea oprită: nu se adună nimic

    target = {"cities": ["cluj-napoca"], "age_min": 25, "age_max": 45, "gender": "f", "occupations": ["profesoar"], "interests": ["artizanat"]}
    estimate = client.post("/api/v1/promotions/estimate", headers=sh, json=target).json()
    assert estimate["label"] == "sub 5 persoane" and estimate["low"]
    assert client.post("/api/v1/promotions/estimate", headers=sh, json={"age_min": 40, "age_max": 30}).status_code == 422
    assert client.post("/api/v1/promotions/estimate", headers=sh, json={"interests": ["politica"]}).status_code == 422
    assert client.post(f"/api/v1/market/{ie}/promote", headers=ah, json={"days": 3, "target": target}).status_code == 404

    created = client.post(f"/api/v1/market/{ie}/promote", headers=sh, json={"days": 3, "target": target})
    assert created.status_code == 201, created.text
    promotion = created.json()["id"]
    assert client.post(f"/api/v1/market/{ie}/promote", headers=sh, json={"days": 1}).status_code == 409
    assert client.post(f"/api/v1/market/{other}/promote", headers=sh, json={"days": 1}).status_code == 201
    assert "cel mult 2" in client.post(f"/api/v1/market/{third}/promote", headers=sh, json={"days": 1}).json()["detail"]

    served = client.get("/api/v1/promoted?limit=5", headers=ah).json()
    mine = next(item for item in served if item["promotion_id"] == promotion)
    assert mine["listing"]["id"] == ie and "Ești din Cluj-Napoca" in mine["reasons"] and any("artizanat" in reason for reason in mine["reasons"])
    for headers in (bh, th, dh):  # alt oraș / minoră / fără personalizare: doar promovarea pentru toată lumea
        assert [item["promotion_id"] for item in client.get("/api/v1/promoted?limit=5", headers=headers).json()] == [promotion + 1]
    assert client.get("/api/v1/promoted?limit=5", headers=sh).json() == []  # nu-ți vezi propriile promovări

    for _ in range(3):
        client.get("/api/v1/promoted?limit=5", headers=ah)
    assert promotion not in [item["promotion_id"] for item in client.get("/api/v1/promoted?limit=5", headers=ah).json()]  # maxim 3 pe zi

    assert client.post(f"/api/v1/promotions/{promotion}/click", headers=ah).status_code == 204
    assert client.post(f"/api/v1/promotions/{promotion}/click", headers=ah).status_code == 204  # un singur clic numărat
    assert client.post(f"/api/v1/promotions/{promotion + 1}/hide", headers=bh).status_code == 204
    assert client.get("/api/v1/promoted?limit=5", headers=bh).json() == []

    stats = {item["id"]: item for item in client.get("/api/v1/promotions", headers=sh).json()}
    assert stats[promotion]["impressions"] == 3 and stats[promotion]["clicks"] == 1 and stats[promotion]["active"]
    assert all(set(item) == {"id", "listing_id", "title", "target", "starts_at", "ends_at", "active", "impressions", "clicks"} for item in stats.values())  # doar cifre, fără persoane
    assert client.post(f"/api/v1/promotions/{promotion}/stop", headers=ah).status_code == 404
    assert client.post(f"/api/v1/promotions/{promotion}/stop", headers=sh).status_code == 204
    assert client.post(f"/api/v1/market/{third}/promote", headers=sh, json={"days": 7}).status_code == 201

    assert client.delete("/api/v1/me/interests", headers=ah).status_code == 204
    assert client.get("/api/v1/me/interests", headers=ah).json() == []

def test_market_search_and_city_filter(client):
    seller, sh = register(client, "vanzator")
    buyer, bh = register(client, "cumparator")
    client.patch("/api/v1/me", headers=sh, json={"city": "Brașov"})
    bike = make_listing(client, sh, "Bicicletă de munte", "sport")
    make_listing(client, sh, "Rochie de vară", "moda")
    assert [item["id"] for item in client.get("/api/v1/market?q=bicicleta", headers=bh).json()] == [bike]
    assert len(client.get("/api/v1/market?city=brasov", headers=bh).json()) == 2
    assert client.get("/api/v1/market?city=Cluj", headers=bh).json() == []
    assert client.post("/api/v1/market", headers=sh, json={"title": "Ceva", "description": "Descriere bună", "price_bani": 100, "category": "inexistenta"}).status_code == 422

def test_topics_are_recognised_from_text_and_hashtags():
    from app.topics import classify, cosine
    assert list(classify("Azi am făcut sarmale și cozonac după rețeta bunicii 😋")) == ["gatit"]
    assert classify("Drumeție pe munte, traseu spre cascadă #natura")["natura"] == 1
    assert classify("Vând ie cusută manual, tradiție din Maramureș")["artizanat"] == 1
    assert classify("Bună dimineața tuturor") == {}
    assert cosine({"gatit": 2, "natura": 1}, {"gatit": 4, "natura": 2}) > 0.99 and cosine({"gatit": 1}, {"auto": 1}) == 0

def feed_ids(client, headers, mode="pentru-tine", exclude=()):
    response = client.post("/api/v1/feed", headers=headers, json={"mode": mode, "exclude": list(exclude), "limit": 20})
    assert response.status_code == 200, response.text
    return response.json()["posts"]

def test_engagement_signals_teach_the_feed(client):
    viewer, vh = register(client, "viewer")
    cook, ch = register(client, "bucatar")
    fan, fh = register(client, "fan")
    friend, frh = register(client, "prieten")
    befriend(client, viewer, vh, friend, frh)

    old_recipe = post(client, ch, "public", body="Rețetă de ciorbă de perișoare, pofta bună!")
    sarmale = post(client, ch, "public", body="Sarmale în foi de varză, rețeta bunicii")
    football = post(client, ch, "public", body="Aseară am fost la meci de fotbal, ce gol!")
    joke = post(client, ch, "public", body="Un banc bun: haha 😂")
    friends_post = post(client, frh, "friends", body="Mi-am luat bicicletă nouă")
    assert sarmale["topics"] == ["gatit"] and sarmale["likes"] == 0

    # Aprecieri, comentarii, salvări: contori, notificări și interese.
    liked = client.post(f"/api/v1/posts/{old_recipe['id']}/like", headers=vh).json()
    assert liked == {"likes": 1, "comments": 0, "liked": True, "saved": False, "reaction": "like", "top_reactions": ["like"]}
    comment = client.post(f"/api/v1/posts/{old_recipe['id']}/comments", headers=vh, json={"body": "Arată delicios!"})
    assert comment.status_code == 201 and comment.json()["can_delete"]
    assert client.post(f"/api/v1/posts/{old_recipe['id']}/save", headers=vh).json()["saved"] is True
    assert [item["body"] for item in client.get(f"/api/v1/posts/{old_recipe['id']}/comments", headers=ch).json()] == ["Arată delicios!"]
    texts = [item["text"] for item in client.get("/api/v1/notifications", headers=ch).json()]
    assert any("a apreciat" in text for text in texts) and any("a comentat" in text for text in texts)
    assert client.get("/api/v1/me/interests", headers=vh).json()[0]["category"] == "gatit"
    assert client.post(f"/api/v1/posts/{friends_post['id']}/like", headers=fh).status_code == 404  # nu o poate vedea

    # Semnale implicite: cât a stat pe ecran, cât din video.
    assert client.post("/api/v1/signals", headers=vh, json={"items": [{"post_id": joke["id"], "dwell_ms": 9000, "video_pct": 95}]}).status_code == 204
    levels = {item["category"]: item["level"] for item in client.get("/api/v1/me/interests", headers=vh).json()}
    assert "umor" in levels and levels["gatit"] == 100

    # „Pentru tine”: prietenul primul, apoi gătitul înaintea fotbalului, cu motive.
    posts = feed_ids(client, vh)
    order = [item["id"] for item in posts]
    assert order.index(friends_post["id"]) < order.index(football["id"]) and order.index(sarmale["id"]) < order.index(football["id"])
    assert order.index(old_recipe["id"]) > order.index(sarmale["id"])  # deja apreciată și comentată: coboară
    reasons = next(item["reasons"] for item in posts if item["id"] == sarmale["id"])
    assert any("gătit" in reason for reason in reasons) and any("Interacționezi des cu Bucatar" in reason for reason in reasons)
    assert any("prieten cu Prieten" in reason for reason in next(item["reasons"] for item in posts if item["id"] == friends_post["id"]))

    # „Oameni ca tine”: fanul are aceleași gusturi și a apreciat fotbalul -> fotbalul urcă pentru viewer, cu motiv.
    client.post(f"/api/v1/posts/{sarmale['id']}/like", headers=fh)
    client.post(f"/api/v1/posts/{old_recipe['id']}/like", headers=fh)
    client.post(f"/api/v1/posts/{football['id']}/like", headers=fh)
    football_item = next(item for item in feed_ids(client, vh) if item["id"] == football["id"])
    assert any("gusturi asemănătoare" in reason for reason in football_item["reasons"])

    # „Nu mă interesează” ascunde și scade interesul; „Cele mai noi” e cronologic; exclude pentru paginare.
    before = {item["category"]: item["level"] for item in client.get("/api/v1/me/interests", headers=vh).json()}
    assert client.post(f"/api/v1/posts/{joke['id']}/hide", headers=vh).status_code == 204
    assert joke["id"] not in [item["id"] for item in feed_ids(client, vh)]
    after = {item["category"]: item["level"] for item in client.get("/api/v1/me/interests", headers=vh).json()}
    assert after.get("umor", 0) < before["umor"]
    newest = [item["id"] for item in feed_ids(client, vh, "noi")]
    assert newest == sorted(newest, reverse=True)
    assert [item["id"] for item in feed_ids(client, vh, "prieteni")] == [friends_post["id"]]
    assert friends_post["id"] not in [item["id"] for item in feed_ids(client, vh, exclude=[friends_post["id"]])]

    # Ștergerea postării șterge și interacțiunile.
    assert client.delete(f"/api/v1/posts/{old_recipe['id']}", headers=ch).status_code == 204

def test_people_you_may_know_and_lookalike_promotions(client):
    ana, ah = register(client, "ana")
    bob, bh = register(client, "bogdan")
    cora, ch = register(client, "cora")
    dan, dh = register(client, "dan")
    befriend(client, ana, ah, bob, bh)
    befriend(client, bob, bh, cora, ch)
    client.patch("/api/v1/me", headers=ah, json={"city": "Sibiu", "birth_date": "1990-01-01"})
    client.patch("/api/v1/me", headers=dh, json={"city": "Sibiu", "birth_date": "1990-01-01"})
    client.patch("/api/v1/me", headers=ch, json={"birth_date": "1990-01-01"})
    people = {item["user"]["id"]: item["reasons"] for item in client.get("/api/v1/suggestions", headers=ah).json()}
    assert people[cora["id"]] == ["1 prieten comun"] and people[dan["id"]] == ["Tot din Sibiu"] and bob["id"] not in people

    # Publicul asemănător: fanii lui Bogdan (Cora a apreciat ce postează) iubesc artizanatul; Ana la fel, Dan nu.
    item = post(client, bh, "public", body="Am terminat o ie cusută manual, tradiție din bătrâni")
    client.post(f"/api/v1/posts/{item['id']}/like", headers=ch)
    client.post(f"/api/v1/posts/{item['id']}/save", headers=ah)
    car = post(client, ch, "public", body="Vând mașină Dacia, motor diesel")
    client.post(f"/api/v1/posts/{car['id']}/like", headers=dh)
    listing = make_listing(client, bh)
    assert client.post(f"/api/v1/market/{listing}/promote", headers=bh, json={"days": 1, "target": {"lookalike": True}}).status_code == 201
    assert any("asemănătoare cu clienții" in reason for entry in client.get("/api/v1/promoted", headers=ah).json() for reason in entry["reasons"])
    assert client.get("/api/v1/promoted", headers=dh).json() == []


def test_reactions_like_facebook(client):
    a, ah = register(client, "ana")
    b, bh = register(client, "bogdan")
    c, ch = register(client, "cora")
    item = post(client, ah, "public", body="Am terminat maratonul!")
    assert client.post(f"/api/v1/posts/{item['id']}/react", headers=bh, json={"kind": "love"}).json()["reaction"] == "love"
    stats = client.post(f"/api/v1/posts/{item['id']}/react", headers=ch, json={"kind": "wow"}).json()
    assert stats["likes"] == 2 and set(stats["top_reactions"]) == {"love", "wow"}
    changed = client.post(f"/api/v1/posts/{item['id']}/react", headers=bh, json={"kind": "haha"}).json()
    assert changed["reaction"] == "haha" and changed["likes"] == 2  # schimbare, nu reacție nouă
    assert client.post(f"/api/v1/posts/{item['id']}/like", headers=bh).json()["reaction"] is None  # apăsare scurtă: o scoate
    assert client.post(f"/api/v1/posts/{item['id']}/react", headers=ch, json={"kind": "wow"}).json()["likes"] == 0  # aceeași: o scoate
    assert client.post(f"/api/v1/posts/{item['id']}/react", headers=bh, json={"kind": "inima"}).status_code == 422
    assert any("Ador" in note["text"] for note in client.get("/api/v1/notifications", headers=ah).json())

def test_ludo_played_inside_a_live(client):
    host, hh = register(client, "gazda")
    ana, ah = register(client, "ana")
    viewer, vh = register(client, "spectator")
    befriend(client, host, hh, ana, ah)
    befriend(client, host, hh, viewer, vh)
    sh, wh = connect(client, hh)
    sa, wa = connect(client, ah)
    sv, wv = connect(client, vh)
    try:
        live = client.post("/api/v1/live", headers=hh, json={"title": "Seară de joc", "visibility": "friends"}).json()
        wh.send_json({"type": "live-join", "live_id": live["id"]}); receive_until(wh, "live-state")
        wa.send_json({"type": "live-join", "live_id": live["id"]}); receive_until(wa, "live-state")
        wv.send_json({"type": "live-join", "live_id": live["id"]}); receive_until(wv, "live-state")
        wa.send_json({"type": "live-game", "live_id": live["id"], "action": "ludo-open"})
        assert receive_until(wa, "error")["detail"] == "Doar gazda pornește jocurile."
        wh.send_json({"type": "live-game", "live_id": live["id"], "action": "ludo-open", "theme": "iarna"})
        assert receive_until(wa, "live-ludo")["game"]["theme"] == "iarna"
        wh.send_json({"type": "live-ludo", "live_id": live["id"], "action": "join"})
        receive_until(wa, "live-ludo")
        wa.send_json({"type": "live-ludo", "live_id": live["id"], "action": "join"})
        game = receive_until(wa, "live-ludo")["game"]
        assert [seat["name"] for seat in game["seats"] if seat] == ["Gazda", "Ana"]
        wh.send_json({"type": "live-game", "live_id": live["id"], "action": "ludo-start"})
        game = receive_until(wa, "live-ludo")["game"]
        assert game["status"] == "playing" and game["turn"] == 0
        wa.send_json({"type": "live-ludo", "live_id": live["id"], "action": "roll"})
        assert receive_until(wa, "error")["detail"] == "Nu e rândul tău să dai cu zarul."
        wh.send_json({"type": "live-ludo", "live_id": live["id"], "action": "roll"})
        game = receive_until(wa, "live-ludo")["game"]
        assert 1 <= game["last"]["roll"] <= 6
        # Spectatorul care nu joacă vede aceeași aruncare, în timp real, dar nu poate juca în locul altora.
        seen = None
        for _ in range(12):
            event = wv.receive_json()
            if event["type"] == "live-ludo" and event["game"]["last"] and event["game"]["last"].get("roll") == game["last"]["roll"] and event["game"]["status"] == "playing":
                seen = event["game"]
                break
        assert seen and seen["move_id"] == game["move_id"]
        wv.send_json({"type": "live-ludo", "live_id": live["id"], "action": "roll"})
        assert receive_until(wv, "error")["detail"] == "Nu joci la această masă."
        # Cine intră după ce a pornit jocul vede tabla în starea curentă.
        wa.send_json({"type": "live-join", "live_id": live["id"]})
        assert receive_until(wa, "live-state")["ludo"]["status"] == "playing"
    finally:
        sh.__exit__(None, None, None); sa.__exit__(None, None, None); sv.__exit__(None, None, None)
