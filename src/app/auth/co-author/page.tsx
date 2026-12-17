import "@/app/app-styles";
import { Suspense } from "react";
import { CoauthorLogin } from "@/components/coauthor-login";

export default function CoauthorAuthPage({
  searchParams,
}: {
  searchParams: Promise<{ ended?: string }>;
}) {
  return <Suspense fallback={<main className="loading-screen">Loading invite…</main>}>
    <CoauthorAuthRoute searchParams={searchParams} />
  </Suspense>;
}

async function CoauthorAuthRoute({
  searchParams,
}: {
  searchParams: Promise<{ ended?: string }>;
}) {
  const query = await searchParams;
  return <CoauthorLogin endedMessage={query.ended === "1"
    ? "Your temporary editing session for the grocery list has ended."
    : ""} />;
}
