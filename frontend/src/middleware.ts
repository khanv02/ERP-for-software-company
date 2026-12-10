import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { canAccessRoute, getDefaultRoute, isUserRole } from '@erp/shared';
import { isSupabaseConfigured } from '@/lib/supabase';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
const DEV_MODE_COOKIE = 'erp-dev-mode';

function redirectTo(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  return NextResponse.redirect(url);
}

export async function middleware(request: NextRequest) {
  const isDevRuntime = process.env.NODE_ENV !== 'production';
  const pathname = request.nextUrl.pathname;
  const isDevRoute = pathname === '/dev-mode' || pathname.startsWith('/dev-mode/');
  const isHealthRoute = pathname === '/health';
  const isLoginRoute = pathname === '/login';
  const isAuthCallback = pathname === '/auth/callback';
  const isSetPasswordRoute = pathname === '/set-password';

  if (isAuthCallback || isHealthRoute) {
    return NextResponse.next();
  }

  // Isolated Dev Sandbox route: strictly unavailable in production builds.
  if (isDevRoute) {
    if (!isDevRuntime) {
      return new NextResponse('Not Found', { status: 404 });
    }
    return NextResponse.next();
  }

  // Isolated Dev Mode session: allowed ONLY during `pnpm dev`, never overlaps Live Auth.
  if (isDevRuntime && request.cookies.get(DEV_MODE_COOKIE)?.value === '1' && !isLoginRoute) {
    return NextResponse.next();
  }

  if (!isSupabaseConfigured()) {
    if (!isDevRuntime) {
      return NextResponse.json(
        { error: { code: 'AUTH_UNAVAILABLE', message: 'Supabase Auth is not configured' } },
        { status: 503 },
      );
    }
    return redirectTo(request, '/dev-mode');
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: { name: string; value: string; options?: CookieOptions }[],
      ) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return isLoginRoute ? response : redirectTo(request, '/login');
  }

  if (isSetPasswordRoute) {
    return response;
  }

  // Enforce RBAC on the Next.js server using authoritative profiles.role (V2).
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, status')
    .eq('id', user.id)
    .maybeSingle();

  const activeRole =
    profile && profile.status !== 'inactive' && isUserRole(profile.role)
      ? profile.role
      : null;

  if (!activeRole) {
    return isLoginRoute ? response : redirectTo(request, '/login');
  }

  if (isLoginRoute) {
    return redirectTo(request, getDefaultRoute(activeRole));
  }

  if (!canAccessRoute(activeRole, pathname)) {
    return redirectTo(request, getDefaultRoute(activeRole));
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)'],
};
