import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  allowedDevOrigins: ["127.0.0.1", "192.168.1.7", "192.168.1.10"],
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    // The marketing landing page is a static file; the app lives at /dashboard.
    return [{ source: "/", destination: "/landing.html" }];
  },
};

export default nextConfig;
