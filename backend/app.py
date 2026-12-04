"""HTTP API for Hokie Trade email verification.

Endpoints (all JSON):

    GET  /api/health       -> 200 {"status": "ok"}
    POST /api/send-code    {"email": "..."}
         200 {"sent": true}
         400 {"error": "..."}                      not a @vt.edu email / bad body
         429 {"error": "...", "retryAfter": 20}    asked for a new code too soon
         503 {"error": "..."}                      the email could not be sent
    POST /api/verify       {"email": "...", "code": "123456"}
         200 {"verified": true}
         400 {"error": "..."}                      bad body
         401 {"verified": false, "error": "..."}   wrong, expired or used-up code

Run it from `backend/`:

    export SMTP_HOST=... SMTP_USERNAME=... SMTP_PASSWORD=...
    python app.py

Settings (environment variables):

    PORT             port to listen on, defaults to 8000
    ALLOWED_ORIGINS  comma-separated web origins allowed to call the API
                     (only matters for the web build), defaults to
                     http://localhost:8081, Expo's web dev server
"""

from __future__ import annotations

import logging
import os

from flask import Flask, Response, jsonify, request

from email_verification import EmailSendError, InvalidEmailError, SmtpConfig
from verification_store import ResendTooSoonError, VerificationStore

logger = logging.getLogger(__name__)

DEFAULT_ALLOWED_ORIGINS = "http://localhost:8081"

INVALID_EMAIL_MESSAGE = "Enter a VT email ending in @vt.edu to get a code."
SEND_FAILED_MESSAGE = "We couldn't send the email right now. Try again in a minute."
WRONG_CODE_MESSAGE = "That code is wrong or has expired. Check it or request a new one."


def _json_field(name: str) -> str | None:
    """Return a string field from the JSON body, or None if it's missing or not a string."""
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return None
    value = body.get(name)
    return value if isinstance(value, str) else None


def create_app(
    store: VerificationStore | None = None,
    smtp_config: SmtpConfig | None = None,
    allowed_origins: list[str] | None = None,
) -> Flask:
    """Build the Flask app.

    Args:
        store: where codes are kept. A new in-memory store if omitted.
        smtp_config: mail settings. Read from the environment on each send if omitted.
        allowed_origins: web origins allowed by CORS. Read from ALLOWED_ORIGINS if omitted.
    """
    app = Flask(__name__)
    codes = store or VerificationStore()
    origins = allowed_origins
    if origins is None:
        raw = os.environ.get("ALLOWED_ORIGINS", DEFAULT_ALLOWED_ORIGINS)
        origins = [o.strip() for o in raw.split(",") if o.strip()]

    @app.after_request
    def add_cors_headers(response: Response) -> Response:
        # Phones running Expo Go don't use CORS; this is only for the web build.
        origin = request.headers.get("Origin")
        if origin and origin in origins:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "Content-Type"
            response.headers["Vary"] = "Origin"
        return response

    @app.get("/api/health")
    def health() -> tuple[Response, int]:
        return jsonify(status="ok"), 200

    @app.post("/api/send-code")
    def send_code() -> tuple[Response, int]:
        email = _json_field("email")
        if email is None:
            return jsonify(error=INVALID_EMAIL_MESSAGE), 400
        try:
            codes.send_code(email, config=smtp_config)
        except InvalidEmailError:
            return jsonify(error=INVALID_EMAIL_MESSAGE), 400
        except ResendTooSoonError as exc:
            response = jsonify(error=str(exc), retryAfter=exc.retry_after)
            response.headers["Retry-After"] = str(exc.retry_after)
            return response, 429
        except EmailSendError:
            logger.exception("Could not send verification email")
            return jsonify(error=SEND_FAILED_MESSAGE), 503
        return jsonify(sent=True), 200

    @app.post("/api/verify")
    def verify() -> tuple[Response, int]:
        email = _json_field("email")
        code = _json_field("code")
        if email is None or code is None:
            return jsonify(error="Send both an email and a code."), 400
        if codes.verify(email, code):
            return jsonify(verified=True), 200
        return jsonify(verified=False, error=WRONG_CODE_MESSAGE), 401

    return app


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    # 0.0.0.0 so a phone on the same Wi-Fi can reach it. Port 8000 because
    # macOS uses 5000 for AirPlay.
    create_app().run(host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
