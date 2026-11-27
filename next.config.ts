import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sharp"],
  experimental: {
    serverActions: {
      allowedOrigins: ["*.github.dev", "*.app.github.dev", "localhost:3000"],
    },
  },
};

export default nextConfig;
