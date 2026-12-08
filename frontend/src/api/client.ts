const API_BASE: string = import.meta.env.VITE_API_BASE ?? '';

/** An API failure with a message that is safe to show to the user as-is. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const FIELD_LABELS: Record<string, string> = {
  origin: 'Origin',
  destination: 'Destination',
  departure: 'Departure',
  load_lb: 'Load weight',
  interval_miles: 'Checkpoint interval',
  include_hos: 'Driver breaks',
  routes: 'Routes',
  lat: 'latitude',
  lon: 'longitude',
  label: 'name',
};

/**
 * Flatten a DRF validation body such as `{"origin": {"lat": ["..."]}, "non_field_errors": ["..."]}`
 * into readable lines like "Origin latitude: ...".
 */
export function validationMessages(body: unknown, path: string[] = []): string[] {
  if (typeof body === 'string') {
    const where = path.filter((p) => p !== 'non_field_errors').map((p) => FIELD_LABELS[p] ?? p);
    return [where.length ? `${where.join(' ')}: ${body}` : body];
  }
  if (Array.isArray(body)) {
    return body.flatMap((item) => validationMessages(item, path));
  }
  if (body && typeof body === 'object') {
    return Object.entries(body).flatMap(([key, value]) => validationMessages(value, [...path, key]));
  }
  return [];
}

function throttleMessage(retryAfterHeader: string | null): string {
  const seconds = Number(retryAfterHeader);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return 'Too many trip requests from this address. Please wait a while and try again.';
  }
  const minutes = Math.ceil(seconds / 60);
  return `Too many trip requests from this address. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

async function errorFromResponse(res: Response): Promise<ApiError> {
  if (res.status === 429) {
    return new ApiError(429, throttleMessage(res.headers.get('Retry-After')));
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Not JSON (e.g. a proxy error page): fall through to the generic message.
  }
  if (body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string') {
    return new ApiError(res.status, body.detail);
  }
  if (res.status === 400 && body) {
    const lines = validationMessages(body);
    if (lines.length) return new ApiError(400, lines.join(' '));
  }
  return new ApiError(res.status, `The server returned an error (${res.status}). Please try again.`);
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
  }
  if (!res.ok) throw await errorFromResponse(res);
  return (await res.json()) as T;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

export function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : 'Something went wrong. Please try again.';
}
