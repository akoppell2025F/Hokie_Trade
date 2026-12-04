/**
 * Tests for the verification API client (src/api/verificationApi.ts).
 * fetch is replaced with a jest mock, so no network calls are made.
 */
import { NETWORK_ERROR, UNKNOWN_ERROR, sendCode, verifyCode } from '../src/api/verificationApi';

const BASE = 'http://api.test';

// Build a fake fetch that answers with this status and JSON body.
const fakeFetch = (status: number, body?: unknown) =>
  jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: body === undefined
      ? () => Promise.reject(new Error('no body'))
      : () => Promise.resolve(body),
  } as unknown as Response);

describe('sendCode', () => {
  test('posts the trimmed email as JSON to /api/send-code', async () => {
    const fetchFn = fakeFetch(200, { sent: true });

    await sendCode('  hokie@vt.edu ', fetchFn, BASE);

    expect(fetchFn).toHaveBeenCalledWith(`${BASE}/api/send-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'hokie@vt.edu' }),
    });
  });

  test('returns ok on success', async () => {
    await expect(sendCode('hokie@vt.edu', fakeFetch(200, { sent: true }), BASE))
      .resolves.toEqual({ ok: true });
  });

  test("passes along the server's error message", async () => {
    const fetchFn = fakeFetch(400, { error: 'Enter a VT email ending in @vt.edu to get a code.' });
    await expect(sendCode('hokie@gmail.com', fetchFn, BASE)).resolves.toEqual({
      ok: false,
      error: 'Enter a VT email ending in @vt.edu to get a code.',
    });
  });

  test('includes retryAfter when the server says to wait', async () => {
    const fetchFn = fakeFetch(429, { error: 'Wait 20 seconds before requesting a new code.', retryAfter: 20 });
    await expect(sendCode('hokie@vt.edu', fetchFn, BASE)).resolves.toEqual({
      ok: false,
      error: 'Wait 20 seconds before requesting a new code.',
      retryAfter: 20,
    });
  });

  test('shows a connection message when the server cannot be reached', async () => {
    const fetchFn = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(sendCode('hokie@vt.edu', fetchFn, BASE))
      .resolves.toEqual({ ok: false, error: NETWORK_ERROR });
  });

  test('falls back to a generic message when the error has no JSON body', async () => {
    await expect(sendCode('hokie@vt.edu', fakeFetch(500), BASE))
      .resolves.toEqual({ ok: false, error: UNKNOWN_ERROR });
  });

  test('ignores a non-text error field', async () => {
    await expect(sendCode('hokie@vt.edu', fakeFetch(500, { error: 42 }), BASE))
      .resolves.toEqual({ ok: false, error: UNKNOWN_ERROR });
  });
});

describe('verifyCode', () => {
  test('posts the trimmed email and code to /api/verify', async () => {
    const fetchFn = fakeFetch(200, { verified: true });

    await verifyCode(' hokie@vt.edu', ' 123456 ', fetchFn, BASE);

    expect(fetchFn).toHaveBeenCalledWith(`${BASE}/api/verify`, expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: 'hokie@vt.edu', code: '123456' }),
    }));
  });

  test('returns ok when the server accepts the code', async () => {
    await expect(verifyCode('hokie@vt.edu', '123456', fakeFetch(200, { verified: true }), BASE))
      .resolves.toEqual({ ok: true });
  });

  test('returns the error when the code is wrong', async () => {
    const fetchFn = fakeFetch(401, {
      verified: false,
      error: 'That code is wrong or has expired. Check it or request a new one.',
    });
    await expect(verifyCode('hokie@vt.edu', '000000', fetchFn, BASE)).resolves.toEqual({
      ok: false,
      error: 'That code is wrong or has expired. Check it or request a new one.',
    });
  });

  test('shows a connection message when the server cannot be reached', async () => {
    const fetchFn = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(verifyCode('hokie@vt.edu', '123456', fetchFn, BASE))
      .resolves.toEqual({ ok: false, error: NETWORK_ERROR });
  });
});