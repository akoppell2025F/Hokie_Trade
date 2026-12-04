"""Tests for verification_store.VerificationStore."""

from unittest.mock import patch

import pytest

from email_verification import EmailSendError, InvalidEmailError
from verification_store import ResendTooSoonError, VerificationStore

COOLDOWN = 30


class FakeClock:
    """A clock the tests can move forward by hand."""

    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def store(clock: FakeClock) -> VerificationStore:
    return VerificationStore(
        ttl_seconds=600, max_attempts=5, resend_cooldown_seconds=COOLDOWN, clock=clock
    )


def wrong_code(code: str) -> str:
    """A 6-digit code that is guaranteed to differ from `code`."""
    return "000000" if code != "000000" else "111111"


def fixed_codes(*codes: str):
    """Make generate_verification_code return these codes, in order."""
    return patch("verification_store.generate_verification_code", side_effect=list(codes))


# ---------- correct and wrong codes ----------

def test_correct_code_verifies(store):
    code = store.issue("hokie@vt.edu")
    assert store.verify("hokie@vt.edu", code) is True


def test_wrong_code_fails(store):
    code = store.issue("hokie@vt.edu")
    assert store.verify("hokie@vt.edu", wrong_code(code)) is False


def test_email_is_normalized_on_both_sides(store):
    code = store.issue("  Hokie@VT.EDU ")
    assert store.verify("hokie@vt.edu", code) is True


def test_whitespace_around_code_is_ignored(store):
    code = store.issue("hokie@vt.edu")
    assert store.verify("hokie@vt.edu", f" {code} ") is True


def test_code_for_one_student_does_not_work_for_another(store):
    with fixed_codes("111111", "222222"):
        alice_code = store.issue("alice@vt.edu")
        store.issue("bob@vt.edu")
    assert store.verify("bob@vt.edu", alice_code) is False


def test_unknown_email_fails(store):
    assert store.verify("nobody@vt.edu", "123456") is False


@pytest.mark.parametrize("bad_email", ["", "hokie@gmail.com", "@vt.edu"])
def test_invalid_email_fails_without_raising(store, bad_email):
    assert store.verify(bad_email, "123456") is False


@pytest.mark.parametrize("bad_code", ["", "   ", "12345", "abcdef"])
def test_malformed_code_fails(store, bad_code):
    store.issue("hokie@vt.edu")
    assert store.verify("hokie@vt.edu", bad_code) is False


def test_issue_rejects_non_vt_email(store):
    with pytest.raises(InvalidEmailError):
        store.issue("hokie@gmail.com")


# ---------- single use ----------

def test_code_cannot_be_used_twice(store):
    code = store.issue("hokie@vt.edu")
    assert store.verify("hokie@vt.edu", code) is True
    assert store.verify("hokie@vt.edu", code) is False


# ---------- expiry ----------

def test_code_works_just_before_expiry(store, clock):
    code = store.issue("hokie@vt.edu")
    clock.advance(599)
    assert store.verify("hokie@vt.edu", code) is True


def test_code_expires(store, clock):
    code = store.issue("hokie@vt.edu")
    clock.advance(600)
    assert store.verify("hokie@vt.edu", code) is False
    assert store.has_pending_code("hokie@vt.edu") is False


# ---------- attempt limit ----------

def test_lockout_after_max_wrong_attempts(store):
    code = store.issue("hokie@vt.edu")
    for _ in range(5):
        assert store.verify("hokie@vt.edu", wrong_code(code)) is False
    # The right code no longer works; the student must request a new one.
    assert store.verify("hokie@vt.edu", code) is False
    assert store.has_pending_code("hokie@vt.edu") is False


def test_correct_code_still_works_on_last_attempt(store):
    code = store.issue("hokie@vt.edu")
    for _ in range(4):
        store.verify("hokie@vt.edu", wrong_code(code))
    assert store.verify("hokie@vt.edu", code) is True


# ---------- reissuing ----------

def test_new_code_replaces_old_code(store, clock):
    with fixed_codes("111111", "222222"):
        old = store.issue("hokie@vt.edu")
        clock.advance(COOLDOWN)
        new = store.issue("hokie@vt.edu")
    assert store.verify("hokie@vt.edu", old) is False
    assert store.verify("hokie@vt.edu", new) is True


def test_new_code_resets_attempts(store, clock):
    with fixed_codes("111111", "222222"):
        store.issue("hokie@vt.edu")
        for _ in range(4):
            store.verify("hokie@vt.edu", "999999")
        clock.advance(COOLDOWN)
        new = store.issue("hokie@vt.edu")
    for _ in range(4):
        store.verify("hokie@vt.edu", "999999")
    assert store.verify("hokie@vt.edu", new) is True


def test_has_pending_code(store):
    assert store.has_pending_code("hokie@vt.edu") is False
    store.issue("hokie@vt.edu")
    assert store.has_pending_code("Hokie@VT.edu") is True


# ---------- resend cooldown ----------

def test_resend_too_soon_is_refused(store, clock):
    store.issue("hokie@vt.edu")
    clock.advance(10)
    with pytest.raises(ResendTooSoonError) as info:
        store.issue("Hokie@VT.edu")
    assert info.value.retry_after == 20


def test_refused_resend_keeps_the_old_code(store, clock):
    code = store.issue("hokie@vt.edu")
    with pytest.raises(ResendTooSoonError):
        store.issue("hokie@vt.edu")
    assert store.verify("hokie@vt.edu", code) is True


def test_retry_after_rounds_up(store, clock):
    store.issue("hokie@vt.edu")
    clock.advance(29.5)
    with pytest.raises(ResendTooSoonError) as info:
        store.issue("hokie@vt.edu")
    assert info.value.retry_after == 1


def test_resend_allowed_after_cooldown(store, clock):
    store.issue("hokie@vt.edu")
    clock.advance(COOLDOWN)
    store.issue("hokie@vt.edu")  # does not raise


def test_cooldown_still_applies_after_lockout(store):
    code = store.issue("hokie@vt.edu")
    for _ in range(5):
        store.verify("hokie@vt.edu", wrong_code(code))
    with pytest.raises(ResendTooSoonError):
        store.issue("hokie@vt.edu")


def test_cooldown_is_per_student(store):
    store.issue("alice@vt.edu")
    store.issue("bob@vt.edu")  # does not raise


def test_zero_cooldown_allows_immediate_resend(clock):
    store = VerificationStore(resend_cooldown_seconds=0, clock=clock)
    store.issue("hokie@vt.edu")
    store.issue("hokie@vt.edu")  # does not raise


# ---------- sending ----------

def test_send_code_emails_the_stored_code(store, fake_smtp, smtp_config):
    store.send_code("Hokie@VT.edu", config=smtp_config)

    fake_smtp.send_message.assert_called_once()
    sent = fake_smtp.send_message.call_args.args[0]
    assert sent["To"] == "hokie@vt.edu"
    sent_code = next(word for word in sent.get_content().split() if word.isdigit())
    assert store.verify("hokie@vt.edu", sent_code) is True


def test_send_code_returns_nothing(store, fake_smtp, smtp_config):
    # The code must only reach the student by email, never the API caller.
    assert store.send_code("hokie@vt.edu", config=smtp_config) is None


def test_failed_send_leaves_no_pending_code(store, fake_smtp, smtp_config):
    fake_smtp.factory.side_effect = ConnectionRefusedError("no server")
    with pytest.raises(EmailSendError):
        store.send_code("hokie@vt.edu", config=smtp_config)
    assert store.has_pending_code("hokie@vt.edu") is False


def test_failed_send_does_not_start_cooldown(store, fake_smtp, smtp_config):
    fake_smtp.factory.side_effect = ConnectionRefusedError("no server")
    with pytest.raises(EmailSendError):
        store.send_code("hokie@vt.edu", config=smtp_config)
    fake_smtp.factory.side_effect = None
    store.send_code("hokie@vt.edu", config=smtp_config)  # does not raise


def test_send_code_rejects_non_vt_email(store, fake_smtp, smtp_config):
    with pytest.raises(InvalidEmailError):
        store.send_code("hokie@gmail.com", config=smtp_config)
    fake_smtp.factory.assert_not_called()


# ---------- settings ----------

@pytest.mark.parametrize(
    "kwargs",
    [{"ttl_seconds": 0}, {"max_attempts": 0}, {"resend_cooldown_seconds": -1}],
)
def test_rejects_bad_settings(kwargs):
    with pytest.raises(ValueError):
        VerificationStore(**kwargs)
