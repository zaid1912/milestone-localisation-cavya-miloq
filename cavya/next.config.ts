import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none';",
          },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/stripe/webhooks",
        destination: "/api/stripe/webhooks/",
      },
    ];
  },
  // For handling large payloads in API routes
  api: {
    bodyParser: {
      sizeLimit: "10mb", // Set the limit for the request body
    },
  },

  // Experimental features including serverActions
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb", // Apply your serverActions limit here
    },
  },
  reactStrictMode: false,
};

export default nextConfig;
