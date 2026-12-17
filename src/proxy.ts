import { NextResponse, type NextRequest } from "next/server";
import {
  authContextHeaders,
  hasSupabaseSessionCookie,
} from "@/lib/supabase/auth-context";
import { resolveSupabaseConfiguration } from "@/lib/supabase/config";
import { groceryShareCartCookie, groceryShareTokenCookie } from "@/lib/grocery-sharing";

const publicPages = new Set(["/", "/privacy", "/terms"]);

export function proxy(request: NextRequest) {
  const guestToken = request.cookies.get(groceryShareTokenCookie)?.value;
  const guestCartId = request.cookies.get(groceryShareCartCookie)?.value;
  const pathname = request.nextUrl.pathname;
  const guestRoute = pathname.startsWith("/shared/groceries/") ||
    pathname === "/auth/co-author" ||
    pathname.startsWith("/login/co-author") ||
    pathname.startsWith("/api/grocery-share");
  if (guestToken && guestCartId && !guestRoute) {
    const destination = new URL(`/shared/groceries/${guestCartId}`, request.url);
    return NextResponse.redirect(destination);
  }

  // These pages are the same for everyone. Browsers may keep a copy for instant Back/Forward, but
  // must check for a newer version on each visit, so a deployment shows up right away.
  if (publicPages.has(pathname)) {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "private, no-cache");
    return response;
  }

  const configuration = resolveSupabaseConfiguration();
  if (configuration.status !== "configured") return NextResponse.next({ request });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(authContextHeaders.status);
  requestHeaders.delete(authContextHeaders.email);
  const hasSession = hasSupabaseSessionCookie(
    request.cookies.getAll().map(({ name }) => name),
  );
  requestHeaders.set(
    authContextHeaders.status,
    hasSession ? "session-present" : "unauthenticated",
  );

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  applyNoStoreHeaders(response);
  return response;
}

function applyNoStoreHeaders(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Expires", "0");
  response.headers.set("Pragma", "no-cache");
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
