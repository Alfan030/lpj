import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { canAccessWebRoute, normalizeRole, type CanonicalRole } from '@/lib/rbac';

function copyCookiesAndCacheHeaders(source: NextResponse, target: NextResponse) {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
  for (const header of ['cache-control', 'expires', 'pragma']) {
    const value = source.headers.get(header);
    if (value) target.headers.set(header, value);
  }
  return target;
}

export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Wajib kecualikan webhook Telegram, preview gambar, serta panggilan PDF internal ber-secret
  const expectedSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  const internalSecret = (request.headers.get('x-internal-preview-secret') || '').trim();
  const isInternalDocExportCall =
    Boolean(expectedSecret && internalSecret === expectedSecret) &&
    /^\/api\/documents\/[^/]+\/(pdf|excel)$/.test(pathname);

  if (
    pathname === '/api/telegram' ||
    pathname.startsWith('/api/telegram/') ||
    pathname.startsWith('/api/documents/preview-') ||
    isInternalDocExportCall
  ) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  let hasSupabaseClaims = false;

  if (supabaseUrl && supabaseKey) {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
          Object.entries(headers).forEach(([key, value]) =>
            supabaseResponse.headers.set(key, value)
          );
        },
      },
    });

    const { data } = await supabase.auth.getClaims();
    hasSupabaseClaims = Boolean(data?.claims);
  }

  const pinCookieRaw = request.cookies.get('lpj_auth_session')?.value;
  const hasVerifiedPinSession = Boolean(pinCookieRaw);
  const isAuthenticated = hasSupabaseClaims || hasVerifiedPinSession;

  let resolvedRole: CanonicalRole = 'owner';
  if (pinCookieRaw) {
    try {
      const parsed = JSON.parse(decodeURIComponent(pinCookieRaw));
      if (parsed?.role) resolvedRole = normalizeRole(parsed.role);
    } catch {
      // Ignore
    }
  } else if (hasSupabaseClaims && supabaseUrl && supabaseKey) {
    try {
      const supabase = createServerClient(supabaseUrl, supabaseKey, {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll() {},
        },
      });
      const { data: userData } = await supabase.auth.getUser();
      if (userData?.user?.id) {
        const { data: prof } = await supabase
          .from('user_profiles')
          .select('role')
          .eq('id', userData.user.id)
          .maybeSingle();
        if (prof?.role) {
          resolvedRole = normalizeRole(prof.role);
        } else if (userData.user.app_metadata?.role) {
          resolvedRole = normalizeRole(userData.user.app_metadata.role);
        }
      }
    } catch {
      // Fallback ke owner bila profil belum dimigrasi
    }
  }

  const isPublicRoute =
    pathname.startsWith('/login') ||
    pathname.startsWith('/auth') ||
    pathname === '/api/telegram' ||
    pathname.startsWith('/api/telegram/') ||
    pathname.startsWith('/api/documents/preview-');

  if (!isAuthenticated && pathname.startsWith('/api/') && !isPublicRoute) {
    return copyCookiesAndCacheHeaders(
      supabaseResponse,
      NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 })
    );
  }

  if (!isAuthenticated && !isPublicRoute) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    if (pathname !== '/') {
      loginUrl.searchParams.set('next', pathname);
    }
    return copyCookiesAndCacheHeaders(
      supabaseResponse,
      NextResponse.redirect(loginUrl)
    );
  }

  if (isAuthenticated && pathname.startsWith('/login')) {
    const nextParam = request.nextUrl.searchParams.get('next');
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = nextParam && nextParam.startsWith('/') ? nextParam : '/';
    homeUrl.searchParams.delete('next');
    return copyCookiesAndCacheHeaders(
      supabaseResponse,
      NextResponse.redirect(homeUrl)
    );
  }

  // Penegakan RBAC URL & API terlarang di server
  if (isAuthenticated && pathname.startsWith('/api/users') && resolvedRole !== 'owner') {
    return copyCookiesAndCacheHeaders(
      supabaseResponse,
      NextResponse.json({ error: 'Akses ditolak (403 Forbidden).' }, { status: 403 })
    );
  }
  if (isAuthenticated && pathname.startsWith('/api/ocr-faktur') && resolvedRole === 'staff') {
    return copyCookiesAndCacheHeaders(
      supabaseResponse,
      NextResponse.json({ error: 'Akses ditolak (403 Forbidden).' }, { status: 403 })
    );
  }
  if (
    isAuthenticated &&
    !pathname.startsWith('/api/') &&
    !pathname.startsWith('/login') &&
    !pathname.startsWith('/auth') &&
    !canAccessWebRoute(resolvedRole, pathname)
  ) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = '/';
    return copyCookiesAndCacheHeaders(supabaseResponse, NextResponse.redirect(homeUrl));
  }

  return supabaseResponse;
}
