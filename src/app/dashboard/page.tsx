import "@/app/app-styles";
import { Suspense } from "react";
import type { Metadata } from "next";
import { DashboardRoute } from "@/components/dashboard-route";

export const metadata: Metadata = {
  title: "Dashboard · Budyetti",
};

export default function DashboardPage() {
  return (
    <Suspense fallback={<main className="loading-screen">Loading Budyetti…</main>}>
      <DashboardRoute retryHref="/dashboard" />
    </Suspense>
  );
}
