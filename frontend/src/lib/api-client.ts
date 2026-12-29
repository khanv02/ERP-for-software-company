import { apiErrorSchema, type LoginInput, type Profile } from '@erp/shared';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const payload: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = apiErrorSchema.safeParse(payload);
    if (parsed.success) {
      const { code, message, details } = parsed.data.error;
      throw new ApiClientError(res.status, code, message, details);
    }
    throw new ApiClientError(res.status, 'REQUEST_FAILED', res.statusText);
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

export function changePasswordApi(input: {
  currentPassword?: string;
  newPassword: string;
}) {
  return apiFetch<{ data: { user: Profile } }>('/api/v1/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
