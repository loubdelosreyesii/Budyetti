import type { MetadataRoute } from "next";

// Lets people add Budyetti to their Home Screen and open it full-screen like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Budyetti",
    short_name: "Budyetti",
    description: "Plan your budget, log spending, and track cards, loans, and groceries.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f2f2f7",
    theme_color: "#f2f2f7",
    icons: [
      { src: "/icon.png", sizes: "192x192", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Add expense", short_name: "Add expense", url: "/dashboard?quick=expense" },
    ],
  };
}
