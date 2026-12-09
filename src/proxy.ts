import { NextResponse, type NextRequest } from "next/server";
import {
  authContextHeaders,
  hasSupabaseSessionCookie,
} from "@/lib/supabase/auth-context";
import { resolveSupabaseConfiguration } from "@/lib/supabase/config";

export function proxy(request: NextRequest) {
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
