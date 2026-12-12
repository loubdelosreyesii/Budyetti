import { NextRequest, NextResponse } from "next/server";
import { createSupabaseRpcClient } from "@/lib/supabase/service";
import { groceryShareCartCookie, groceryShareTokenCookie } from "@/lib/grocery-sharing";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(groceryShareTokenCookie)?.value ?? "";
  if (!token) return NextResponse.json({ error: "No active temporary session." }, { status: 401 });
  const supabase = createSupabaseRpcClient();
  const { data, error } = await supabase.rpc("grocery_coauthor_state", { p_token: token });
  if (error) return expiredResponse(error.message);
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get(groceryShareTokenCookie)?.value ?? "";
  if (!token) return NextResponse.json({ error: "No active temporary session." }, { status: 401 });
  try {
    const body = await request.json() as { action?: unknown; item?: unknown };
    const action = typeof body.action === "string" ? body.action : "";
    const supabase = createSupabaseRpcClient();
    const { data, error } = await supabase.rpc("mutate_grocery_coauthor_item", {
      p_token: token,
      p_action: action,
      p_item: body.item as never,
    });
    if (error) return expiredResponse(error.message);
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "The change could not be saved." }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const token = request.cookies.get(groceryShareTokenCookie)?.value ?? "";
  if (token) {
    const supabase = createSupabaseRpcClient();
    await supabase.rpc("end_grocery_coauthor_session", { p_token: token });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(groceryShareTokenCookie);
  response.cookies.delete(groceryShareCartCookie);
  return response;
}

function expiredResponse(message: string) {
  const response = NextResponse.json({ error: message, expired: true }, { status: 401 });
  response.cookies.delete(groceryShareTokenCookie);
  response.cookies.delete(groceryShareCartCookie);
  return response;
}
