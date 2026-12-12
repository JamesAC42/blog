import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  // Lets several dev servers share one checkout (each with its own NEXT_DIST_DIR).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // Uploads pass through the proxy (src/proxy.ts), which buffers request bodies.
  // The media API accepts images up to 10 MB; leave room for the multipart framing.
  experimental: { proxyClientMaxBodySize: "11mb" },
  images: {
    remotePatterns: [
      // Cloudflare R2: r2.dev dev URLs and the custom media domain
      { protocol: "https", hostname: "**.r2.dev" },
      { protocol: "https", hostname: "**.jamescrovo.com" },
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The admin and its API are private: never cached, never indexed.
      {
        source: "/(admin|login|api/admin)/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      { source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
  // Addresses of the previous site.
  async redirects() {
    return [
      { source: "/blog", destination: "/articles", permanent: true },
      { source: "/blog/:slug", destination: "/articles/:slug", permanent: true },
      { source: "/projects", destination: "/#work", permanent: false },
      { source: "/aboutme", destination: "/#about", permanent: false },
      { source: "/journal/:path*", destination: "/", permanent: false },
      { source: "/gallery", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
