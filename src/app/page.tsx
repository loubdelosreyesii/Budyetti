import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Dashboard } from "@/components/dashboard";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";

export default function Home() {
  return (
    <Suspense fallback={<main className="loading-screen">Loading Budyetti…</main>}>
      <DashboardRoute />
    </Suspense>
  );
}

async function DashboardRoute() {
  await connection();
  const currentDate = new Date().toISOString().slice(0, 10);
  if (!isSupabaseConfigured()) {
    return <Dashboard previewMode currentDate={currentDate} />;
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase!.auth.getUser();

  if (error || !user) {
    redirect("/auth");
  }

  return <Dashboard userEmail={user.email ?? ""} currentDate={currentDate} />;
}
