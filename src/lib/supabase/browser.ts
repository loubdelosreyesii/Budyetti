"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { resolveSupabaseConfiguration } from "@/lib/supabase/config";

let browserClient: SupabaseClient<Database> | null = null;

export function createSupabaseBrowserClient() {
  const configuration = resolveSupabaseConfiguration();
  if (configuration.status === "unconfigured") return null;
  if (configuration.status === "invalid") {
    console.error("Supabase configuration is invalid. Use an HTTPS project URL and a public key.");
    throw new Error("Budyetti isn't available right now. Please try again later.");
  }

  browserClient ??= createBrowserClient<Database>(
    configuration.url,
    configuration.key,
    { cookieOptions: { secure: process.env.NODE_ENV === "production" } },
  );
  return browserClient;
}
