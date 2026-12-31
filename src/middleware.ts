import { NextResponse, type NextRequest } from 'next/server';
import { getAppUrl } from '@/lib/auth/config';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth/session';

const PUBLIC_PATHS = ['/login', '/api/health', '/api/auth', '/api/locale', '/api/theme', '/manifest.webmanifest', '/sw.js', '/icons', '/favicon.ico'];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;
  const appUrl = getAppUrl();

  if (pathname === '/login') {
    if (session) {
      return NextResponse.redirect(new URL('/', appUrl));
    }
    return NextResponse.next();
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (!session) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/login', appUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
};
