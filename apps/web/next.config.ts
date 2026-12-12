import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  headers: () => [
    // Keeps the back button from showing a private page after signing out.
    {
      source: "/((?!_next/).*)",
      headers: [{ key: "Cache-Control", value: "no-store" }],
    },
    {
      source: "/api/:path*",
      headers: [{ key: "x-vercel-enable-rewrite-caching", value: "0" }],
    },
  ],
  rewrites: () => [
    {
      source: "/api/:path*",
      destination: `${process.env.API_ORIGIN}/api/:path*`,
    },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
