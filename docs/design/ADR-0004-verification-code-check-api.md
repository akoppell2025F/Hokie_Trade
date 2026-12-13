# ADR-0004: Check verification codes on a small Flask API with in-memory storage

- **Status:** Proposed (change to Accepted when the PR is merged)
- **Date:** 2026-12-04
- **Deciders:** Development team (backend and frontend developers, with product owner review)

## Context
- ADR-0001 added `backend/email_verification.py`, which emails a real code but leaves storing and checking it to "the caller". There was no caller, so the Verify screen in `frontend/src/App.tsx` accepted any 6 digits. Verification did nothing.
- The Expo app can't run Python and must not hold the code itself. If the app knew the code, anyone could read it out of the app's network traffic. So the code has to be checked on a server.
- A 6-digit code has 1,000,000 possibilities. Without a limit on guesses, a script could try them all.
- Constraints: stay in Python with tests that never send real email; work with phones on Expo Go over Wi-Fi; keep it small enough for a semester project; no database exists yet.

## Decision
We will add two backend modules and connect the app to them:

1. **`backend/verification_store.py`**: a `VerificationStore` class that keeps one pending code per normalized email. Codes expire after 10 minutes, allow 5 wrong attempts, work once, and are compared with `secrets.compare_digest`. A new code can be requested only 30 seconds after the last one. The time of the last request is kept separately from the code, so the wait still applies after a lockout. The clock is passed in, so tests can check expiry without waiting.
2. **`backend/app.py`**: a Flask app with `POST /api/send-code`, `POST /api/verify` and `GET /api/health`. It turns errors into status codes the app can act on (400 bad email, 429 with `retryAfter`, 503 mail failure, 401 wrong code) and never returns the code.
3. **`frontend/src/api/verificationApi.ts`**: a small `fetch` client. `App.tsx` calls it from **Send code**, **Verify**, and a new **Send a new code** link with a countdown.

### Design summary

```
  [ Expo app ]                 [ backend/app.py ]        [ VerificationStore ]     [ SMTP ]
      |  POST /api/send-code         |                            |                    |
      |----------------------------->|  send_code(email)          |                    |
      |                              |--------------------------->| issue(): cooldown? |
      |                              |                            | store code + expiry|
      |                              |                            |  send_verification_email
      |                              |                            |------------------->|
      |  200 {"sent": true}          |                            |                    |
      |<-----------------------------|                            |                    |
      |                                                                                 |
      |  POST /api/verify {email, code}                           |                    |
      |----------------------------->|  verify(email, code)       |                    |
      |                              |--------------------------->| expired? attempts? |
      |                              |                            | compare_digest     |
      |  200 {"verified": true}  or  401 {"verified": false, ...} |                    |
      |<-----------------------------|                            |                    |
  alt [code requested < 30 s ago]: 429 {"retryAfter": N}; no email sent
  alt [SMTP fails]: 503; the stored code and cooldown are removed so the student can retry
```

## Consequences
- **Positive:**
  - Verification now means something: only the emailed code works, and guessing is limited to 5 tries per code with at most one new code every 30 seconds.
  - Flask has a built-in test client, so the API is tested end to end without a running server.
  - The store's public methods (`issue`, `send_code`, `verify`) don't depend on how codes are stored, so moving to Redis or a database later won't change the API or the app.
  - The app's new screens are covered by interaction tests (`@testing-library/react-native`), not only unit tests.
- **Negative:**
  - Codes live in one server process's memory. They are lost on restart, and the API can't run as several processes until storage moves to a shared store.
  - After verifying, the server doesn't give the app a session token, so later requests (once listings and messages move to the server) can't yet prove who is signed in.
  - Developers now run a Python server next to Expo, and phones need the computer's Wi-Fi IP address in `EXPO_PUBLIC_API_URL`.
  - The limits are per email address, not per device or IP address. Someone can still request codes for many different addresses.
  - Flask is a new runtime dependency.
- **Follow-ups:**
  - Return a signed session token from `/api/verify` and require it on future endpoints.
  - Move code storage to a database or Redis and store a hash of each code instead of the code itself.
  - Add per-IP rate limits when the API is deployed.
  - Update SYSTEM.md to describe the Python backend instead of Firebase Auth.

## Alternatives Considered
| Alternative | Why rejected |
|-------------|--------------|
| Check the code in the app | The app would need to know the code, so anyone could read it from the network traffic or the app's memory. |
| FastAPI instead of Flask | Also a good fit, but it brings in Pydantic and needs `httpx` for its test client. Flask is smaller and its test client is built in. |
| Store codes in a database now | No database exists yet. In-memory storage is enough for the prototype, and the store's methods can stay the same when one is added. |
| Signed, stateless codes (e.g. an HMAC of email + time) | Avoids storage, but can't enforce single use or an attempt limit without storing something anyway. |
| Firebase Auth email link (SYSTEM.md plan) | Rejected in ADR-0001 for the same reasons; the app uses 6-digit codes. |

## Links
- Requirement: [US-007 — Only let me in with the code that was emailed to me](../requirements/verification-code-check-user-stories.md)
- Builds on: [ADR-0001](ADR-0001-python-smtp-email-verification.md), [US-002](../requirements/email-verification-user-stories.md)
- Code: `backend/verification_store.py`, `backend/app.py`, `frontend/src/api/verificationApi.ts`, `frontend/src/App.tsx`
- Tests: `backend/tests/test_verification_store.py`, `backend/tests/test_app.py`, `frontend/__tests__/verificationApi.test.ts`, `frontend/__tests__/verificationFlow.test.tsx`

---

*AI disclosure: drafted with Claude (Opus 5.5) using the course ADR and sequence-diagram templates (`docs/templates/adr.md`, `docs/templates/sequence-diagram.md`), based on the implemented code and its tests. Reviewed and edited by [your name].*