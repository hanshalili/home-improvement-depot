import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // The title, description and canonical link are always in the page head, for people, search engines and link previews.
  htmlLimitedBots: /.*/,
  output: "standalone",
  // A page fetched ahead is kept for a minute, so prices and stock stay fresh.
  experimental: { staleTimes: { static: 60 } },
  outputFileTracingIncludes: {
    "/*": ["./data/catalog.json", "./data/site-content.json"],
  },
  outputFileTracingExcludes: {
    "/*": ["./.env*", "./.local/**", "./storage/**", "./data/source-pages/**", "./tests/**", "./test-results/**", "./playwright-report/**", "./docs/**", "./public/**", "./.git/**"],
  },
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [75, 85],
    minimumCacheTTL: 86400,
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
      ],
    }];
  },
  async redirects() {
    return [
      // Each collection at its short address, as on the old site, whose other addresses follow.
      ...["cabinets", "countertops", "flooring", "hardware", "fixtures", "outdoor-living"].map((slug) => ({ source: `/${slug}`, destination: `/collections/${slug}`, permanent: true })),
      { source: "/copy-of-countertops", destination: "/collections/outdoor-living", permanent: true },
      { source: "/copy-of-outdoor-living", destination: "/collections/flooring", permanent: true },
      { source: "/copy-of-flooring", destination: "/collections/hardware", permanent: true },
      { source: "/copy-of-countertops-1", destination: "/collections/fixtures", permanent: true },
    ];
  },
};

export default config;
