/** The only place the app talks to the server. */

const BASE_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://pg-expense-manager-api.luqman-gohil-pro.workers.dev').replace(/\/$/, '');
const TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 when the server could not be reached. */
    readonly status: number,
    readonly data: Record<string, any> = {}
  ) {
    super(message);
  }
  get isOffline() {
    return this.status === 0;
  }
}

let token: string | null = null;
let onSignedOut: () => void = () => {};

export function setApiToken(value: string | null) {
  token = value;
}

/** Called when the server no longer accepts the session. */
export function setSignedOutHandler(handler: () => void) {
  onSignedOut = handler;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const sentToken = token;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let response: Response;
  let data: any;
  try {
    response = await fetch(`${BASE_URL}/api${path}`, {
      method,
      signal: abort.signal,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    data = await response.json().catch(() => ({}));
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status === 401 && sentToken && sentToken === token) onSignedOut();
    throw new ApiError(data?.error || 'Something went wrong. Please try again.', response.status, data);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T = unknown>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T = unknown>(path: string, body?: unknown) => request<T>('PUT', path, body),
  patch: <T = unknown>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T = unknown>(path: string) => request<T>('DELETE', path),
};

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}
