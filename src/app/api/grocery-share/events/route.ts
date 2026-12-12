import { NextRequest } from "next/server";
import { createSupabaseRpcClient } from "@/lib/supabase/service";
import { groceryShareTokenCookie } from "@/lib/grocery-sharing";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(groceryShareTokenCookie)?.value ?? "";
  if (!token) return new Response("Unauthorized", { status: 401 });
  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, value: unknown) => {
        if (!closed) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`));
      };
      const supabase = createSupabaseRpcClient();
      try {
        while (!closed && !request.signal.aborted) {
          const { data, error } = await supabase.rpc("grocery_coauthor_state", { p_token: token });
          if (error) {
            send("expired", { error: error.message });
            break;
          }
          send("state", data);
          await new Promise((resolve) => setTimeout(resolve, 2500));
        }
      } finally {
        closed = true;
        try { controller.close(); } catch { }
      }
    },
    cancel() {
      closed = true;
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "private, no-cache, no-store",
      Connection: "keep-alive",
    },
  });
}
