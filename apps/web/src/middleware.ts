import { type NextRequest, NextResponse } from 'next/server';

const PUBLIC_PATHS = new Set(['/login', '/register']);

export function middleware(req: NextRequest): NextResponse {
  const { pathname } = req.nextUrl;
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/static') ||
    PUBLIC_PATHS.has(pathname)
  ) {
    return NextResponse.next();
  }
  // Client owns the token in localStorage; the server middleware just
  // forwards requests. Auth-gating happens client-side and via the API.
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next|favicon.ico).*)'],
};
