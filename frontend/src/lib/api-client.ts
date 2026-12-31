import {
  apiErrorSchema,
  type ChangePasswordInput,
  type LoginInput,
  type Profile,
} from '@erp/shared';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

function generateRequestId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `fe-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('X-Request-Id')) {
    headers.set('X-Request-Id', generateRequestId());
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const payload: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const headerRequestId = res.headers.get('x-request-id') ?? undefined;
    const parsed = apiErrorSchema.safeParse(payload);
    if (parsed.success) {
      const { code, message, details, requestId } = parsed.data.error;
      throw new ApiClientError(
        res.status,
        code,
        message,
        details,
        requestId ?? headerRequestId,
      );
    }
    throw new ApiClientError(
      res.status,
      'REQUEST_FAILED',
      res.statusText || `Request failed (HTTP ${res.status})`,
      undefined,
      headerRequestId,
    );
  }

  return payload as T;
}

export interface LoginResponse {
  data: {
    user: Profile;
    requiresPasswordChange: boolean;
  };
}

export function loginApi(input: LoginInput) {
  return apiFetch<LoginResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function logoutApi() {
  return apiFetch<{ data: { ok: boolean } }>('/api/v1/auth/logout', {
    method: 'POST',
  });
}

export function logoutAllApi() {
  return apiFetch<{ data: { ok: boolean } }>('/api/v1/auth/logout-all', {
    method: 'POST',
  });
}

export function changePasswordApi(input: ChangePasswordInput) {
  return apiFetch<{ data: { user: Profile } }>('/api/v1/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
