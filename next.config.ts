import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sharp"],
  outputFileTracingIncludes: {
    "/api/documents/preview-jpg": ["./node_modules/next/dist/compiled/@vercel/og/**/*"],
    "/api/documents/preview-png": ["./node_modules/next/dist/compiled/@vercel/og/**/*"],
    "/api/telegram/webhook": ["./node_modules/next/dist/compiled/@vercel/og/**/*"],
  },
  experimental: {
    serverActions: {
      allowedOrigins: ["*.github.dev", "*.app.github.dev", "localhost:3000"],
    },
  },
};

export default nextConfig;
