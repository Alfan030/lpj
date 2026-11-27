import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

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
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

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
  const claims = data?.claims;

  const { pathname } = request.nextUrl;
  const isPublicRoute =
    pathname.startsWith('/login') ||
    pathname.startsWith('/auth');

  if (!claims && pathname.startsWith('/api/')) {
    return copyCookiesAndCacheHeaders(
      supabaseResponse,
      NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 })
    );
  }

  if (!claims && !isPublicRoute) {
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

  if (claims && pathname.startsWith('/login')) {
    const nextParam = request.nextUrl.searchParams.get('next');
    const targetUrl = request.nextUrl.clone();
    targetUrl.pathname = nextParam && nextParam.startsWith('/') ? nextParam : '/';
    targetUrl.searchParams.delete('next');
    return copyCookiesAndCacheHeaders(
      supabaseResponse,
      NextResponse.redirect(targetUrl)
    );
  }

  return supabaseResponse;
}
