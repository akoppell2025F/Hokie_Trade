# User Stories: Hokie Trade – Checking the Verification Code

## US-007 — Only let me in with the code that was emailed to me

**Story:** As a VT student signing in to Hokie Trade, I want the app to accept only the code that was actually emailed to my @vt.edu address, so that the "✓ Verified @vt.edu" badge means something and nobody can get in by typing random digits.

**Background:** US-002 made the backend email a real 6-digit code, but nothing stored it or checked it. The Verify screen only checked that the input was 6 digits, so `000000` worked for anyone. This story stores each code, checks it on the server, and connects the Expo app's **Send code** and **Verify** buttons to the backend. Design: [ADR-0004](../design/ADR-0004-verification-code-check-api.md).

**Acceptance Criteria**
1. **Correct code:** Given a code was emailed to `hokie@vt.edu`, when the student enters that code, then they are taken to the marketplace.
2. **Wrong code:** Given a code was emailed, when the student enters a different 6-digit code, then they stay on the Verify screen and see "That code is wrong or has expired. Check it or request a new one."
3. **Badly formatted code:** Given the student types fewer than 6 digits or non-digits, when they tap **Verify**, then they see "Enter the 6-digit code we sent to your email." and the server is not contacted.
4. **Expiry:** Given a code was emailed more than 10 minutes ago, when the student enters it, then it is rejected.
5. **Attempt limit:** Given a student has entered 5 wrong codes, when they enter the correct code, then it is rejected and they must request a new one.
6. **Single use:** Given a code has been used to sign in, when it is entered again, then it is rejected.
7. **One code per student:** Given codes were sent to two students, when one student enters the other's code, then it is rejected.
8. **New code replaces the old one:** Given a student requests a new code, when they enter the old code, then it is rejected, and the new code works with a fresh set of 5 attempts.
9. **Resend wait time:** Given a code was sent less than 30 seconds ago, when another is requested for the same address, then no email is sent, the server answers with how many seconds to wait, and the Verify screen shows "Send a new code in Ns" until the wait is over. The wait time also applies after a lockout.
10. **The code never leaves by any route but email:** Given a code is requested, when the server answers the app, then the response does not contain the code.
11. **Mail failure:** Given the mail server can't be reached, when a code is requested, then the student sees "We couldn't send the email right now. Try again in a minute.", no code is stored, and they can try again right away.
12. **No connection:** Given the app can't reach the backend, when the student taps **Send code** or **Verify**, then they see "Can't reach Hokie Trade right now. Check your connection and try again."
13. **No double taps:** Given a request is in progress, when the student taps the button again, then no second request is sent, and the button reads "Sending…" or "Checking…".

**Priority:** Must-have (MoSCoW). Without it, VT verification (PRODUCT.md §5.1) does nothing.

**Implementation and tests:**

| Criterion | Backend test(s) | Frontend test(s) |
|---|---|---|
| 1 | `test_correct_code_verifies`, `test_full_flow_send_then_verify` | `the correct code opens the marketplace` |
| 2 | `test_wrong_code_fails`, `test_verify_wrong_code_returns_401` | `a wrong code shows the server error and stays on the verify screen` |
| 3 | `test_malformed_code_fails` | `a badly formatted code shows an error and does not call the server` |
| 4 | `test_code_expires`, `test_code_works_just_before_expiry` | — |
| 5 | `test_lockout_after_max_wrong_attempts`, `test_verify_locks_out_after_five_wrong_codes` | — |
| 6 | `test_code_cannot_be_used_twice`, `test_verify_code_only_works_once` | — |
| 7 | `test_code_for_one_student_does_not_work_for_another` | — |
| 8 | `test_new_code_replaces_old_code`, `test_new_code_resets_attempts` | `the resend link is locked for 30 seconds, then sends a new code` |
| 9 | `test_resend_too_soon_is_refused`, `test_cooldown_still_applies_after_lockout`, `test_send_code_too_soon_returns_429` | `if a code was just sent, goes to the verify screen with the wait time` |
| 10 | `test_send_code_returns_nothing`, `test_send_code_never_returns_the_code` | — |
| 11 | `test_failed_send_leaves_no_pending_code`, `test_failed_send_does_not_start_cooldown`, `test_send_code_mail_failure_returns_503` | `a server error is shown and the student stays on the login screen` |
| 12 | — | `shows a connection message when the server cannot be reached` (API client tests), `a resend error is shown on the verify screen` |
| 13 | — | `shows "Sending…" and ignores extra taps…`, `shows "Checking…" while the code is being checked` |

Backend tests are in `backend/tests/test_verification_store.py` and `backend/tests/test_app.py`. Frontend tests are in `frontend/__tests__/verificationApi.test.ts` and `frontend/__tests__/verificationFlow.test.tsx`.

**Assumptions / dependencies:**
- The backend (`backend/app.py`) is running and the app's `EXPO_PUBLIC_API_URL` points at it.
- Codes are kept in server memory, so restarting the server clears them. Students just request a new code.
- Out of scope: a sign-in session or token after verifying (the app still trusts its own "verified" state), saving accounts, and moving code storage to a database.

---

*AI disclosure: drafted with Claude (Opus 5.5) using the course user-story template (`docs/templates/user-story.md`), based on the implemented code and its tests. Reviewed and edited by [your name].*