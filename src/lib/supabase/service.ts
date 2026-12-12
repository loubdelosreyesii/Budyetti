import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { resolveSupabaseConfiguration } from "@/lib/supabase/config";

export function createSupabaseRpcClient() {
  const configuration = resolveSupabaseConfiguration();
  if (configuration.status !== "configured") {
    throw new Error("Supabase must be configured to use grocery sharing.");
  }
  return createClient<Database>(
    configuration.url,
    configuration.key,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
