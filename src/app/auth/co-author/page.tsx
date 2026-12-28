import "@/app/app-styles";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CoauthorLogin } from "@/components/coauthor-login";

// Shown as the link preview when an invite is sent in Messenger or another chat.
// The access code stays out of it; it is only in the link itself.
export const metadata: Metadata = {
  title: "Join my Budyetti grocery list",
  description: "You're invited to edit a shared grocery list on Budyetti. Open the link, add your name and join.",
  openGraph: {
    title: "Join my Budyetti grocery list",
    description: "You're invited to edit a shared grocery list on Budyetti. Open the link, add your name and join.",
    type: "website",
    siteName: "Budyetti",
  },
};

export default function CoauthorAuthPage({
  searchParams,
}: {
  searchParams: Promise<{ ended?: string; code?: string }>;
}) {
  return <Suspense fallback={<main className="loading-screen">Loading invite…</main>}>
    <CoauthorAuthRoute searchParams={searchParams} />
  </Suspense>;
}

async function CoauthorAuthRoute({
  searchParams,
}: {
  searchParams: Promise<{ ended?: string; code?: string }>;
}) {
  const query = await searchParams;
  return <CoauthorLogin initialCode={typeof query.code === "string" ? query.code : ""} endedMessage={query.ended === "1"
    ? "Your temporary editing session for the grocery list has ended."
    : ""} />;
}
