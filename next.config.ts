import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Trip tabs are preloaded (see TripTabs). Live updates refresh them, but if one is missed,
    // e.g. while a phone is asleep, never show a preloaded tab more than a minute old.
    staleTimes: { static: 60 },
  },
  // Every page in this app is per-user and rendered on demand, so we use the
  // classic dynamic rendering model instead of Cache Components.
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
