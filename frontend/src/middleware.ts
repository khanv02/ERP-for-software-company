import { NextResponse, type NextRequest } from 'next/server';
import {
  canAccessRouteWithPermissions,
  DEFAULT_ROLE_PERMISSIONS,
  getDefaultRouteForPermissions,
  isUserRole,
  type Profile,
} from '@erp/shared';

const SESSION_COOKIE = 'erp_session';
const DEV_MODE_COOKIE = 'erp-dev-mode';

function redirectTo(request: NextRequest, pathname: string, query?: Record<string, string>) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = '';
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      url.searchParams.set(k, v);
    }
  }
  return NextResponse.redirect(url);
}

export async function middleware(request: NextRequest) {
  const isDevRuntime = process.env.NODE_ENV !== 'production';
  const pathname = request.nextUrl.pathname;
  const isDevRoute = pathname === '/dev-mode' || pathname.startsWith('/dev-mode/');
  const isHealthRoute = pathname === '/health';
  const isLoginRoute = pathname === '/login';
  const isSetPasswordRoute = pathname === '/set-password';

  // Strip any spoofed client header before setting the verified SSR session header below.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete('x-erp-me');
  const incomingRequestId = requestHeaders.get('x-request-id')?.trim();
  const requestId =
    incomingRequestId && /^[A-Za-z0-9._-]{1,64}$/.test(incomingRequestId)
      ? incomingRequestId
      : crypto.randomUUID();
  requestHeaders.set('x-request-id', requestId);

  const nextWithHeaders = () => {
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set('X-Request-Id', requestId);
    return res;
  };
  const redirectWithRequestId = (pathname: string, query?: Record<string, string>) => {
    const res = redirectTo(request, pathname, query);
    res.headers.set('X-Request-Id', requestId);
    return res;
  };

  if (isHealthRoute) {
    return nextWithHeaders();
  }

  // Isolated Dev Sandbox route: strictly unavailable in production builds.
  if (isDevRoute) {
    if (!isDevRuntime) {
      const res = new NextResponse('Not Found', { status: 404 });
      res.headers.set('X-Request-Id', requestId);
      return res;
    }
    return nextWithHeaders();
  }

  // Isolated Dev Mode session: allowed ONLY during `pnpm dev`, never overlaps Live Auth.
  if (isDevRuntime && request.cookies.get(DEV_MODE_COOKIE)?.value === '1' && !isLoginRoute) {
    return nextWithHeaders();
  }

  const sessionToken = request.cookies.get(SESSION_COOKIE)?.value;
  if (!sessionToken) {
    return isLoginRoute ? nextWithHeaders() : redirectWithRequestId('/login');
  }

  const internalApiBase =
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:4000';

  let profile: Profile | null = null;
  let clearStaleCookie = false;
  let accountInactive = false;

  try {
    const apiRes = await fetch(`${internalApiBase}/api/v1/me`, {
      headers: {
        cookie: request.headers.get('cookie') ?? '',
        'x-request-id': requestId,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });

    if (apiRes.ok) {
      const json = (await apiRes.json().catch(() => null)) as { data?: Profile } | null;
      profile = json?.data ?? null;
    } else if (apiRes.status === 403) {
      const errJson = (await apiRes.json().catch(() => null)) as {
        error?: { code?: string };
      } | null;
      if (errJson?.error?.code === 'ACCOUNT_INACTIVE') {
        accountInactive = true;
      }
      clearStaleCookie = true;
    } else if (apiRes.status === 401) {
      clearStaleCookie = true;
    }
  } catch {
    profile = null;
  }

  if (accountInactive || profile?.status === 'inactive') {
    const alreadyInactiveError =
      isLoginRoute && request.nextUrl.searchParams.get('error') === 'inactive';
    const res = alreadyInactiveError
      ? nextWithHeaders()
      : redirectWithRequestId('/login', { error: 'inactive' });
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  if (!profile || !isUserRole(profile.role)) {
    const res = isLoginRoute ? nextWithHeaders() : redirectWithRequestId('/login');
    if (clearStaleCookie) {
      res.cookies.delete(SESSION_COOKIE);
    }
    return res;
  }

  if (profile.status === 'invited') {
    return isSetPasswordRoute
      ? nextWithHeaders()
      : redirectWithRequestId('/set-password');
  }

  const activeRole = profile.role;
  const activePermissions =
    Array.isArray(profile.permissions)
      ? profile.permissions
      : (DEFAULT_ROLE_PERMISSIONS[activeRole] ?? []);

  if (isSetPasswordRoute) {
    return nextWithHeaders();
  }

  if (isLoginRoute || pathname === '/') {
    return redirectWithRequestId(getDefaultRouteForPermissions(activePermissions));
  }

  if (!canAccessRouteWithPermissions(activePermissions, pathname)) {
    return redirectWithRequestId(getDefaultRouteForPermissions(activePermissions));
  }

  requestHeaders.set('x-erp-me', encodeURIComponent(JSON.stringify(profile)));
  return nextWithHeaders();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)'],
};
