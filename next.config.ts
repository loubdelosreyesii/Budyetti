import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  allowedDevOrigins: ["127.0.0.1", "192.168.1.*"],
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
