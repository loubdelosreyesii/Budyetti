import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import "./globals.css";
import { themeBootScript } from "@/lib/theme";

// Only grocery invite codes use this font, so other pages should not download it up front.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  title: "Budyetti — Credit card budgeting",
  description: "Private-by-design credit card budgeting. Review first, save only what you confirm.",
  // Opened from the iPhone Home Screen, Budyetti runs full-screen without Safari's bars.
  appleWebApp: { capable: true, title: "Budyetti", statusBarStyle: "default" },
};

// `viewportFit: "cover"` lets pages read the iPhone safe-area insets (notch, home
// indicator); themeColor tints Safari's bars to the grouped background.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
