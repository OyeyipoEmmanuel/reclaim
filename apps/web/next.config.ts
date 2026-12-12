import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@reclaim/ui", "@reclaim/sdk"],
  output: "standalone",
  async redirects() {
    return [
      { source: "/leaderboard", destination: "/realms", permanent: true },
      { source: "/dev", destination: "/developers", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};
export default config;
