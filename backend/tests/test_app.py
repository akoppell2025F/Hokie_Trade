"""Tests for the Flask API in app.py. No real email is sent (see conftest.fake_smtp)."""

import pytest

from app import create_app
from verification_store import VerificationStore

WEB_ORIGIN = "http://localhost:8081"


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def client(fake_smtp, smtp_config, clock):
    store = VerificationStore(resend_cooldown_seconds=30, clock=clock)
    app = create_app(store=store, smtp_config=smtp_config, allowed_origins=[WEB_ORIGIN])
    app.config["TESTING"] = True
    return app.test_client()


def sent_code(fake_smtp) -> str:
    """The code inside the most recent email the fake server received."""
    message = fake_smtp.send_message.call_args.args[0]
    return str(next(word for word in message.get_content().split() if word.isdigit()))


def wrong_code(code: str) -> str:
    return "000000" if code != "000000" else "111111"


# ---------- health ----------

def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.get_json() == {"status": "ok"}


# ---------- send-code ----------

def test_send_code_sends_email(client, fake_smtp):
    response = client.post("/api/send-code", json={"email": "Hokie@VT.edu"})

    assert response.status_code == 200
    assert response.get_json() == {"sent": True}
    fake_smtp.send_message.assert_called_once()
    assert fake_smtp.send_message.call_args.args[0]["To"] == "hokie@vt.edu"


def test_send_code_never_returns_the_code(client, fake_smtp):
    response = client.post("/api/send-code", json={"email": "hokie@vt.edu"})
    assert sent_code(fake_smtp) not in response.get_data(as_text=True)


@pytest.mark.parametrize("body", [
    {"email": "hokie@gmail.com"},
    {"email": ""},
    {"email": 12345},
    {},
    ["hokie@vt.edu"],
])
def test_send_code_rejects_bad_email(client, fake_smtp, body):
    response = client.post("/api/send-code", json=body)

    assert response.status_code == 400
    assert "@vt.edu" in response.get_json()["error"]
    fake_smtp.factory.assert_not_called()


def test_send_code_rejects_non_json_body(client, fake_smtp):
    response = client.post("/api/send-code", data="email=hokie@vt.edu")
    assert response.status_code == 400
    fake_smtp.factory.assert_not_called()


def test_send_code_too_soon_returns_429(client, clock):
    client.post("/api/send-code", json={"email": "hokie@vt.edu"})
    clock.now += 10
    response = client.post("/api/send-code", json={"email": "hokie@vt.edu"})

    assert response.status_code == 429
    assert response.get_json()["retryAfter"] == 20
    assert response.headers["Retry-After"] == "20"


def test_send_code_allowed_again_after_cooldown(client, clock):
    client.post("/api/send-code", json={"email": "hokie@vt.edu"})
    clock.now += 30
    response = client.post("/api/send-code", json={"email": "hokie@vt.edu"})
    assert response.status_code == 200


def test_send_code_mail_failure_returns_503(client, fake_smtp):
    fake_smtp.factory.side_effect = ConnectionRefusedError("no server")
    response = client.post("/api/send-code", json={"email": "hokie@vt.edu"})

    assert response.status_code == 503
    error = response.get_json()["error"]
    assert "try again" in error.lower()
    assert "no server" not in error  # don't leak server details to the app


# ---------- verify ----------

def test_full_flow_send_then_verify(client, fake_smtp):
    client.post("/api/send-code", json={"email": "hokie@vt.edu"})
    code = sent_code(fake_smtp)

    response = client.post("/api/verify", json={"email": "Hokie@VT.edu", "code": code})

    assert response.status_code == 200
    assert response.get_json() == {"verified": True}


def test_verify_wrong_code_returns_401(client, fake_smtp):
    client.post("/api/send-code", json={"email": "hokie@vt.edu"})
    code = sent_code(fake_smtp)

    response = client.post("/api/verify", json={"email": "hokie@vt.edu", "code": wrong_code(code)})

    assert response.status_code == 401
    body = response.get_json()
    assert body["verified"] is False
    assert "wrong or has expired" in body["error"]


def test_verify_without_sending_first_returns_401(client):
    response = client.post("/api/verify", json={"email": "hokie@vt.edu", "code": "123456"})
    assert response.status_code == 401


def test_verify_code_only_works_once(client, fake_smtp):
    client.post("/api/send-code", json={"email": "hokie@vt.edu"})
    code = sent_code(fake_smtp)
    client.post("/api/verify", json={"email": "hokie@vt.edu", "code": code})

    response = client.post("/api/verify", json={"email": "hokie@vt.edu", "code": code})
    assert response.status_code == 401


def test_verify_locks_out_after_five_wrong_codes(client, fake_smtp):
    client.post("/api/send-code", json={"email": "hokie@vt.edu"})
    code = sent_code(fake_smtp)
    for _ in range(5):
        client.post("/api/verify", json={"email": "hokie@vt.edu", "code": wrong_code(code)})

    response = client.post("/api/verify", json={"email": "hokie@vt.edu", "code": code})
    assert response.status_code == 401


@pytest.mark.parametrize("body", [
    {"email": "hokie@vt.edu"},
    {"code": "123456"},
    {"email": "hokie@vt.edu", "code": 123456},
    {},
])
def test_verify_rejects_bad_body(client, body):
    response = client.post("/api/verify", json=body)
    assert response.status_code == 400


# ---------- CORS ----------

def test_cors_headers_for_allowed_origin(client):
    response = client.get("/api/health", headers={"Origin": WEB_ORIGIN})
    assert response.headers["Access-Control-Allow-Origin"] == WEB_ORIGIN


def test_cors_preflight_for_allowed_origin(client):
    response = client.options(
        "/api/verify",
        headers={
            "Origin": WEB_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    assert response.status_code == 200
    assert response.headers["Access-Control-Allow-Origin"] == WEB_ORIGIN
    assert "POST" in response.headers["Access-Control-Allow-Methods"]
    assert "Content-Type" in response.headers["Access-Control-Allow-Headers"]


def test_no_cors_headers_for_other_origins(client):
    response = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in response.headers


def test_allowed_origins_from_env(monkeypatch, fake_smtp, smtp_config):
    monkeypatch.setenv("ALLOWED_ORIGINS", "http://a.test, http://b.test")
    client = create_app(smtp_config=smtp_config).test_client()

    response = client.get("/api/health", headers={"Origin": "http://b.test"})
    assert response.headers["Access-Control-Allow-Origin"] == "http://b.test"
