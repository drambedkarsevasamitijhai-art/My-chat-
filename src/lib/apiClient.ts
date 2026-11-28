export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, message: string, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let inMemoryAccessToken: string | null = null;
let refreshHandler: (() => Promise<string | null>) | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setRefreshHandler(handler: (() => Promise<string | null>) | null): void {
  refreshHandler = handler;
}

export function getAuthenticatedMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (!url.startsWith('/api/media/')) return url;
  if (!inMemoryAccessToken) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(inMemoryAccessToken)}`;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  timeoutMs?: number;
  skipAuthRetry?: boolean;
  isFormData?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    timeoutMs = 10000,
    skipAuthRetry = false,
    isFormData = false,
  } = options;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    'X-Requested-With': 'VerveChatClient',
  };

  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryAccessToken) {
    headers['Authorization'] = `Bearer ${inMemoryAccessToken}`;
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: 'include',
      body: isFormData
        ? (body as FormData)
        : body !== undefined
          ? JSON.stringify(body)
          : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timer);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(408, 'Request timed out. Please try again.', 'TIMEOUT');
    }
    throw new ApiClientError(0, 'Unable to reach the server. Check your connection.', 'NETWORK');
  } finally {
    window.clearTimeout(timer);
  }

  if (response.status === 401 && !skipAuthRetry && refreshHandler) {
    const newToken = await refreshHandler();
    if (newToken) {
      return apiRequest<T>(path, { ...options, skipAuthRetry: true });
    }
  }

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => null);
  }

  if (!response.ok) {
    const errObj = payload as { error?: string; code?: string } | null;
    throw new ApiClientError(
      response.status,
      errObj?.error || `Request failed (${response.status})`,
      errObj?.code || 'API_ERROR'
    );
  }

  return payload as T;
}
