export function isUnauthenticatedAuthError(error: unknown) {
  if (typeof error !== "object" || error === null) return false;

  const name = "name" in error && typeof error.name === "string" ? error.name : "";
  const status = "status" in error && typeof error.status === "number"
    ? error.status
    : undefined;
  const code = "code" in error && typeof error.code === "string" ? error.code : "";

  return (
    name === "AuthSessionMissingError" ||
    status === 401 ||
    [
      "bad_jwt",
      "refresh_token_already_used",
      "refresh_token_not_found",
      "session_not_found",
    ].includes(code)
  );
}

export function getSanitizedAuthErrorDetails(error: unknown) {
  if (typeof error !== "object" || error === null) {
    return { name: "UnknownError" };
  }

  const rawName = "name" in error && typeof error.name === "string"
    ? error.name
    : "UnknownError";
  const rawStatus = "status" in error && typeof error.status === "number"
    ? error.status
    : undefined;
  const rawCode = "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
  const code = rawCode && /^[A-Za-z0-9_.-]{1,80}$/.test(rawCode)
    ? rawCode
    : undefined;

  return {
    name: rawName.slice(0, 64),
    ...(Number.isInteger(rawStatus) ? { status: rawStatus } : {}),
    ...(code ? { code } : {}),
  };
}
