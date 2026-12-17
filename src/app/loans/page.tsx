import "@/app/app-styles";
import { Suspense } from "react";
import type { Metadata } from "next";
import { DashboardRoute } from "@/components/dashboard-route";

export const metadata: Metadata = {
  title: "Loans · Budyetti",
};

export default function LoansPage() {
  return (
    <Suspense fallback={<main className="loading-screen">Loading Budyetti…</main>}>
      <DashboardRoute initialTab="loans" retryHref="/loans" />
    </Suspense>
  );
}
