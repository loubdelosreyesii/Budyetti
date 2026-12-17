import "@/app/app-styles";
import { Suspense } from "react";
import type { Metadata } from "next";
import { DashboardRoute } from "@/components/dashboard-route";

export const metadata: Metadata = {
  title: "Income · Budyetti",
};

export default function IncomePage() {
  return (
    <Suspense fallback={<main className="loading-screen">Loading Budyetti…</main>}>
      <DashboardRoute initialTab="income" retryHref="/income" />
    </Suspense>
  );
}
