// Session Bearer token is kept strictly in JS module memory (never localStorage or sessionStorage).
let memoryToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function registerUnauthorizedHandler(handler: () => void): void {
  onUnauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  requiredPlan?: string;

  constructor(message: string, status: number, code?: string, requiredPlan?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requiredPlan = requiredPlan;
  }
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    auth?: boolean;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const { method = 'GET', body, auth = true, signal, timeoutMs } = options;
  const headers: Record<string, string> = {};

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth && memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }

  const controller = new AbortController();
  let timedOut = false;
  let timerId: number | null = null;

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      throw new ApiError('Request cancelled.', 0, 'ABORTED');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  if (timeoutMs && timeoutMs > 0) {
    timerId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    if (timedOut) {
      throw new ApiError(
        'The request took longer than expected and timed out. Please try again.',
        408,
        'TIMEOUT',
      );
    }
    if (signal?.aborted) {
      throw new ApiError('Generation was cancelled.', 0, 'ABORTED');
    }
    throw new ApiError('Unable to reach the server. Check your connection and try again.', 0);
  } finally {
    if (timerId !== null) window.clearTimeout(timerId);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : {};

  if (!response.ok) {
    if (response.status === 401 && auth && memoryToken && onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
    const message =
      typeof data?.error === 'string' && data.error.trim().length > 0
        ? data.error
        : `Request failed with status ${response.status}.`;
    throw new ApiError(
      message,
      response.status,
      typeof data?.code === 'string' ? data.code : undefined,
      typeof data?.requiredPlan === 'string' ? data.requiredPlan : undefined,
    );
  }

  return data as T;
}

export async function downloadAuthenticatedCsv(path: string, filename: string): Promise<void> {
  if (!memoryToken) {
    throw new ApiError('Please sign in to export your history.', 401);
  }
  const response = await fetch(path, {
    headers: { Authorization: `Bearer ${memoryToken}` },
  });
  if (!response.ok) {
    throw new ApiError('Unable to export CSV right now.', response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
