import { NextRequest, NextResponse } from "next/server";
import { createSupabaseRpcClient } from "@/lib/supabase/service";
import {
  groceryShareCartCookie,
  groceryShareTokenCookie,
} from "@/lib/grocery-sharing";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as { code?: unknown; displayName?: unknown };
    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      return NextResponse.json(
        { error: "Enter the 6-character invite code." },
        { status: 400 },
      );
    }
    const supabase = createSupabaseRpcClient();
    const { data, error } = await supabase.rpc("join_grocery_share", {
      p_access_code: code,
      p_display_name: displayName,
    });
    if (error) {
      const match = error.message.match(/^MAX_COAUTHORS\|([^|]+)\|([^|]+)\|(\d+)$/);
      if (match) {
        return NextResponse.json({
          error: "Maximum Users Reached",
          errorCode: "MAX_COAUTHORS",
          cartName: match[1],
          ownerName: match[2],
          maxCoauthors: Number(match[3]),
        }, { status: 409 });
      }
      return NextResponse.json(
        { error: error.message || "This invite code has expired or is invalid." },
        { status: 400 },
      );
    }
    const joined = data as Record<string, unknown> | null;
    const token = typeof joined?.token === "string" ? joined.token : "";
    const cartId = typeof joined?.cart_id === "string" ? joined.cart_id : "";
    const expiresAt = typeof joined?.expires_at === "string" ? joined.expires_at : "";
    if (!token || !cartId || !expiresAt) {
      return NextResponse.json({ error: "The shared list could not be opened." }, { status: 500 });
    }
    const response = NextResponse.json({ cartId, expiresAt });
    const cookieOptions = {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: new Date(expiresAt),
    };
    response.cookies.set(groceryShareTokenCookie, token, cookieOptions);
    response.cookies.set(groceryShareCartCookie, cartId, cookieOptions);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return NextResponse.json(
      { error: "The invite could not be processed. Try again." },
      { status: 500 },
    );
  }
}
