export const USERNAME_MAX_LENGTH = 30;

/** Trims whitespace, collapses inner runs of spaces and enforces the length limit. */
export function normalizeUsername(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").slice(0, USERNAME_MAX_LENGTH).trim();
}

/** Dashboard heading: "Hi, {username}!" when a username is set, otherwise "Overview". */
export function dashboardGreeting(username: string | null | undefined): string {
  const name = normalizeUsername(username);
  return name ? `Hi, ${name}!` : "Overview";
}
