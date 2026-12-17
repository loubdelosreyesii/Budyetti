import { headers } from "next/headers";
import { authContextHeaders } from "@/lib/supabase/auth-context";
import { resolveSupabaseConfiguration } from "@/lib/supabase/config";

export type ServerAuthState =
  | { status: "unconfigured" }
  | { status: "unauthenticated" }
  | { status: "session-present" }
  | { status: "authenticated"; user: { email: string | null } }
  | { status: "error"; reason: "configuration" | "verification" };

export async function getServerAuthState(): Promise<ServerAuthState> {
  const configuration = resolveSupabaseConfiguration();
  if (configuration.status === "unconfigured") return { status: "unconfigured" };
  if (configuration.status === "invalid") {
    console.error("Supabase must be configured with a valid HTTPS URL and public key.");
    return { status: "error", reason: "configuration" };
  }

  const requestHeaders = await headers();
  const authStatus = requestHeaders.get(authContextHeaders.status);
  if (authStatus === "unauthenticated") return { status: "unauthenticated" };
  if (authStatus === "session-present") return { status: "session-present" };
  if (authStatus !== "authenticated") {
    return { status: "error", reason: "verification" };
  }

  return {
    status: "authenticated",
    user: { email: requestHeaders.get(authContextHeaders.email) },
  };
}
