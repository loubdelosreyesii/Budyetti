import assert from "node:assert/strict";
import test from "node:test";
import {
  getSanitizedAuthErrorDetails,
  isUnauthenticatedAuthError,
} from "./auth-errors.ts";
import {
  hasSupabaseSessionCookie,
  resolveAuthContext,
} from "./auth-context.ts";

test("classifies missing or invalid sessions as unauthenticated", () => {
  assert.equal(
    isUnauthenticatedAuthError({
      name: "AuthSessionMissingError",
      status: 400,
      code: undefined,
    }),
    true,
  );
  assert.equal(
    isUnauthenticatedAuthError({
      name: "AuthApiError",
      status: 401,
      code: "session_not_found",
    }),
    true,
  );
  assert.equal(
    isUnauthenticatedAuthError({
      name: "AuthApiError",
      status: 400,
      code: "refresh_token_not_found",
    }),
    true,
  );
  assert.equal(
    isUnauthenticatedAuthError({
      name: "AuthApiError",
      status: 400,
      code: "refresh_token_already_used",
    }),
    true,
  );
});

test("classifies thrown missing-session errors as unauthenticated", () => {
  const error = new Error("No session found");
  error.name = "AuthSessionMissingError";

  assert.equal(isUnauthenticatedAuthError(error), true);
});

test("does not mistake transient auth service errors for signed-out users", () => {
  assert.equal(
    isUnauthenticatedAuthError({
      name: "AuthRetryableFetchError",
      status: 503,
      code: undefined,
    }),
    false,
  );
});

test("sanitizes auth error diagnostics without exposing messages", () => {
  const details = getSanitizedAuthErrorDetails({
    name: "AuthRetryableFetchError",
    status: 503,
    code: "service_unavailable",
    message: "Sensitive provider response",
  });

  assert.deepEqual(details, {
    name: "AuthRetryableFetchError",
    status: 503,
    code: "service_unavailable",
  });
  assert.equal("message" in details, false);
});

test("resolves verified claims, missing sessions, and transient verification errors", () => {
  assert.deepEqual(
    resolveAuthContext({ sub: "user-id", email: "user@example.com" }),
    { status: "authenticated", email: "user@example.com" },
  );
  assert.deepEqual(resolveAuthContext(null), { status: "unauthenticated" });
  assert.deepEqual(
    resolveAuthContext(null, { name: "AuthSessionMissingError" }),
    { status: "unauthenticated" },
  );
  assert.deepEqual(
    resolveAuthContext(null, { name: "AuthRetryableFetchError", status: 503 }),
    { status: "error" },
  );
});

test("recognizes Supabase auth cookies including chunked session cookies", () => {
  assert.equal(hasSupabaseSessionCookie(["sb-project-auth-token"]), true);
  assert.equal(hasSupabaseSessionCookie(["sb-project-auth-token.0"]), true);
  assert.equal(hasSupabaseSessionCookie(["sb-project-auth-token-code-verifier"]), false);
  assert.equal(hasSupabaseSessionCookie(["theme=dark"]), false);
});
