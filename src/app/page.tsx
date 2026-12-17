import type { Metadata, Viewport } from "next";
import "./landing.css";
import { Closing } from "@/components/landing/closing";
import { Comparison } from "@/components/landing/comparison";
import { DemoProvider } from "@/components/landing/demo-provider";
import { Hero } from "@/components/landing/hero";
import { HorizonOverview } from "@/components/landing/horizon-overview";
import { LiveTour } from "@/components/landing/live-tour";
import { Navbar } from "@/components/landing/navbar";
import { SharedGroceries } from "@/components/landing/shared-groceries";
import { StickyCta } from "@/components/landing/sticky-cta";
import { TrustAndFaq } from "@/components/landing/trust-and-faq";

export const metadata: Metadata = {
  title: "Budyetti — Payday & Cutoff Budget Planner",
  description: "A semi-monthly budget planner for Philippine peso earners. Keep your All Month, 1st Cutoff and 2nd Cutoff balances side by side.",
};

// Lets the sticky bar read the phone's safe-area inset.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function LandingPage() {
  return (
    <div id="top" className="landing-root w-full overflow-x-clip bg-slate-50 text-base leading-normal text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar />
      <main>
        <Hero />
        <DemoProvider>
          <HorizonOverview />
          <LiveTour />
        </DemoProvider>
        <SharedGroceries />
        <Comparison />
        <TrustAndFaq />
      </main>
      <Closing />
      <StickyCta />
    </div>
  );
}
