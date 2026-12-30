import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { normalizeAccessCode } from "@/lib/grocery-sharing";

// The link preview Messenger (and other chats) show for a co-author invite: a picture of
// the join card with the code in its six boxes. Colours are literal because an image
// cannot read the app's CSS tokens; they match the light theme.
const green = "#0b6e4f";
const label = "#1c1c1e";
const secondary = "#6c6c70";

// The icon does not depend on the request, so it is read once.
const iconData = readFile(join(process.cwd(), "public/brand/budyetti-icon-128.png"))
  .then((bytes) => `data:image/png;base64,${bytes.toString("base64")}`)
  .catch(() => "");

export async function GET(request: NextRequest) {
  const code = normalizeAccessCode(request.nextUrl.searchParams.get("code") ?? "");
  const cells = Array.from({ length: 6 }, (_, index) => code.length === 6 ? code[index] : "");
  const icon = await iconData;

  const image = new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", background: "linear-gradient(180deg, #e5e5ea 0%, #f2f2f7 100%)" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 880, padding: "44px 64px 40px", borderRadius: 36, background: "#ffffff", boxShadow: "0 18px 50px rgba(0,0,0,0.12)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {/* ImageResponse draws plain <img> elements; next/image does not apply here. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {icon && <img src={icon} width={64} height={64} style={{ borderRadius: 16 }} alt="" />}
            <span style={{ fontSize: 44, color: label, letterSpacing: -1 }}>Budyetti</span>
          </div>
          <div style={{ display: "flex", marginTop: 26, fontSize: 52, color: label, letterSpacing: -1 }}>Join shared grocery list</div>
          <div style={{ display: "flex", marginTop: 10, fontSize: 26, color: secondary }}>You&apos;re invited to edit a shared grocery list.</div>
          <div style={{ display: "flex", gap: 16, marginTop: 34 }}>
            {cells.map((character, index) => <div key={index} style={{ display: "flex", width: 104, height: 112, alignItems: "center", justifyContent: "center", border: "3px solid #d1d1d6", borderRadius: 20, background: "#ffffff", color: green, fontSize: 60 }}>{character}</div>)}
          </div>
          <div style={{ display: "flex", width: "100%", height: 86, marginTop: 34, alignItems: "center", justifyContent: "center", borderRadius: 20, background: green, color: "#ffffff", fontSize: 32 }}>Join list &amp; start editing →</div>
          <div style={{ display: "flex", marginTop: 24, fontSize: 24, color: secondary }}>Temporary access. Restricted strictly to Grocery Items.</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
  image.headers.set("Cache-Control", "public, max-age=3600");
  return image;
}
