// Talks to the Python verification API in backend/app.py.
//
// The server address comes from EXPO_PUBLIC_API_URL (set it in frontend/.env.local).
// On a phone running Expo Go, "localhost" means the phone itself, so use your
// computer's Wi-Fi IP address there, e.g. EXPO_PUBLIC_API_URL=http://192.168.1.20:8000

// Must be written exactly as process.env.EXPO_PUBLIC_API_URL so Expo can inline it.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/+$/, '');

export const NETWORK_ERROR = "Can't reach Hokie Trade right now. Check your connection and try again.";
export const UNKNOWN_ERROR = 'Something went wrong. Try again.';

export type ApiResult =
  | { ok: true }
  // retryAfter is set when the server says to wait before asking for a new code.
  | { ok: false; error: string; retryAfter?: number };

type FetchFn = typeof fetch;

type ErrorBody = { error?: unknown; retryAfter?: unknown };

const readBody = async (response: Response): Promise<ErrorBody> => {
  try {
    const body: unknown = await response.json();
    return typeof body === 'object' && body !== null ? (body as ErrorBody) : {};
  } catch {
    return {};
  }
};

const postJson = async (
  path: string,
  payload: Record<string, string>,
  fetchFn: FetchFn,
  baseUrl: string,
): Promise<ApiResult> => {
  let response: Response;
  try {
    response = await fetchFn(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false, error: NETWORK_ERROR };
  }

  if (response.ok) return { ok: true };

  const body = await readBody(response);
  const error = typeof body.error === 'string' && body.error ? body.error : UNKNOWN_ERROR;
  if (typeof body.retryAfter === 'number' && body.retryAfter > 0) {
    return { ok: false, error, retryAfter: body.retryAfter };
  }
  return { ok: false, error };
};

// Ask the server to email a verification code to a @vt.edu address.
export const sendCode = (
  email: string,
  fetchFn: FetchFn = fetch,
  baseUrl: string = API_URL,
): Promise<ApiResult> => postJson('/api/send-code', { email: email.trim() }, fetchFn, baseUrl);

// Check the code the student typed. ok: true only if the server accepted it.
export const verifyCode = (
  email: string,
  code: string,
  fetchFn: FetchFn = fetch,
  baseUrl: string = API_URL,
): Promise<ApiResult> =>
  postJson('/api/verify', { email: email.trim(), code: code.trim() }, fetchFn, baseUrl);