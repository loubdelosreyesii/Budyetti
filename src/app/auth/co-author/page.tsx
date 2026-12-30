import "@/app/app-styles";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { CoauthorLogin } from "@/components/coauthor-login";
import { inviteUrl, normalizeAccessCode } from "@/lib/grocery-sharing";

const title = "Join my Budyetti grocery list";
const description = "You're invited to edit a shared grocery list on Budyetti. Open the link, add your name and join.";

/** Public origin of this request, for the absolute URLs link previews need. */
async function requestOrigin() {
  const list = await headers();
  const host = (list.get("x-forwarded-host") ?? list.get("host") ?? "").split(",")[0].trim();
  if (!host) return "";
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const forwarded = list.get("x-forwarded-proto")?.split(",")[0].trim();
  return `${forwarded === "http" || local ? "http" : "https"}://${host}`;
}

// The link preview when an invite is sent in Messenger or another chat: a picture of the
// join card with the code, which is already in the link itself.
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}): Promise<Metadata> {
  const query = await searchParams;
  const code = normalizeAccessCode(typeof query.code === "string" ? query.code : "");
  const origin = await requestOrigin();
  if (!origin) return { title, description, openGraph: { title, description, type: "website", siteName: "Budyetti" } };
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "Budyetti",
      url: code ? inviteUrl(origin, code) : `${origin}/auth/co-author`,
      images: [{
        url: `${origin}/api/grocery-share/invite-image?code=${code}`,
        width: 1200,
        height: 630,
        alt: code ? `Budyetti grocery list invite — code ${code}` : "Budyetti grocery list invite",
      }],
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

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
