import hashlib
import hmac
import io
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
import pytest
from PIL import Image
from fastapi.testclient import TestClient
from sqlalchemy import select
from app.main import create_app
from app.models import Order, User

PASSWORD = "un-test-local-cu-parola-lunga!"

@pytest.fixture
def client(tmp_path, monkeypatch):
    for key in ("OPENAI_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "SMTP_HOST", "MODERATION_BLOCK_TERMS"):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("AI_MODERATION_ENABLED", "false")
    monkeypatch.setenv("EMAIL_DELIVERY", "file")
    app = create_app("sqlite:///" + (tmp_path / "test.db").as_posix(), "test-secret-with-more-than-thirty-two-characters", tmp_path)
    with TestClient(app) as test_client:
        yield test_client

def register(client, name):
    response = client.post("/api/v1/auth/register", json={"username": name, "display_name": name.title(), "email": name + "@example.com", "password": PASSWORD})
    assert response.status_code == 201, response.text
    result = response.json()
    return result["user"], {"Authorization": "Bearer " + result["access_token"]}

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
    content = next(client.app.state.outbox_dir.glob("*.eml")).read_text()
    # EmailMessage quoted-printable may wrap the URL; parse the decoded content.
    from email import policy
    from email.parser import Parser
    content = Parser(policy=policy.default).parsestr(content).get_content()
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
