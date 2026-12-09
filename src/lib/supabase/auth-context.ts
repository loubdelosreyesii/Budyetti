import { isUnauthenticatedAuthError } from "./auth-errors.ts";

export const authContextHeaders = {
  status: "x-budyetti-auth-state",
  email: "x-budyetti-auth-email",
} as const;

export function hasSupabaseSessionCookie(cookieNames: string[]) {
  return cookieNames.some((name) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name));
}

export type AuthContext =
  | { status: "authenticated"; email: string | null }
  | { status: "unauthenticated" }
  | { status: "error" };

export function resolveAuthContext(
  claims: { sub?: unknown; email?: unknown } | null | undefined,
  error?: unknown,
): AuthContext {
  if (error != null) {
    return isUnauthenticatedAuthError(error)
      ? { status: "unauthenticated" }
      : { status: "error" };
  }
  if (typeof claims?.sub !== "string") return { status: "unauthenticated" };

  return {
    status: "authenticated",
    email: typeof claims.email === "string" ? claims.email : null,
  };
}
