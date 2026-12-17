import "@/app/app-styles";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SharedGroceryWorkspace } from "@/components/shared-grocery-workspace";
import { groceryShareTokenCookie } from "@/lib/grocery-sharing";

export default function SharedGroceryPage({
  params,
}: {
  params: Promise<{ listId: string }>;
}) {
  return <Suspense fallback={<main className="loading-screen">Opening shared grocery list…</main>}>
    <SharedGroceryRoute params={params} />
  </Suspense>;
}

async function SharedGroceryRoute({
  params,
}: {
  params: Promise<{ listId: string }>;
}) {
  const { listId } = await params;
  const cookieStore = await cookies();
  if (!cookieStore.get(groceryShareTokenCookie)?.value) {
    redirect("/auth/co-author");
  }
  return <SharedGroceryWorkspace cartId={listId} />;
}
