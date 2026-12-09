export type SupabaseConfiguration =
  | { status: "unconfigured" }
  | {
      status: "invalid";
      reason: "incomplete" | "invalid-url" | "url-credentials" | "https-required";
    }
  | { status: "configured"; url: string; key: string };

export function resolveSupabaseConfiguration(
  url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  isProduction = process.env.NODE_ENV === "production",
): SupabaseConfiguration {
  if (!url && !key) return { status: "unconfigured" };
  if (!url || !key) return { status: "invalid", reason: "incomplete" };

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return { status: "invalid", reason: "invalid-url" };
  }

  if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash) {
    return { status: "invalid", reason: "url-credentials" };
  }

  const isLoopback =
    parsedUrl.hostname === "localhost" ||
    parsedUrl.hostname === "127.0.0.1" ||
    parsedUrl.hostname === "[::1]";
  const allowsLocalHttp =
    !isProduction && parsedUrl.protocol === "http:" && isLoopback;

  if (parsedUrl.protocol !== "https:" && !allowsLocalHttp) {
    return { status: "invalid", reason: "https-required" };
  }

  return { status: "configured", url: parsedUrl.origin, key };
}
