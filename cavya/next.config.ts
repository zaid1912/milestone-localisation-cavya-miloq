import type { NextConfig } from "next";

// Bundle analyzer - enable with ANALYZE=true npm run build
const withBundleAnalyzer = require("@next/bundle-analyzer")({
  enabled: process.env.ANALYZE === "true",
});

const nextConfig: NextConfig = {
  /* config options here */
  async headers() {
    return [
      {
        // Apply strict CSP to all routes EXCEPT Miloq app routes
        source: "/((?!miloq-app).*)",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none';",
          },
        ],
      },
      {
        // Allow Miloq app routes to be embedded (for iframe)
        source: "/miloq-app/:path*",
        headers: [
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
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
      // Miloq Vite dev server assets (temporary until Phase 3)
      // These handle Vite's absolute paths when loaded in iframe
      {
        source: "/@vite/:path*",
        destination: `${
          process.env.NEXT_PUBLIC_MILOQ_FRONTEND_URL || "http://localhost:8080"
        }/@vite/:path*`,
      },
      {
        source: "/@react-refresh",
        destination: `${
          process.env.NEXT_PUBLIC_MILOQ_FRONTEND_URL || "http://localhost:8080"
        }/@react-refresh`,
      },
      {
        source: "/src/:path*",
        destination: `${
          process.env.NEXT_PUBLIC_MILOQ_FRONTEND_URL || "http://localhost:8080"
        }/src/:path*`,
      },
      {
        source: "/node_modules/:path*",
        destination: `${
          process.env.NEXT_PUBLIC_MILOQ_FRONTEND_URL || "http://localhost:8080"
        }/node_modules/:path*`,
      },
      {
        source: "/assets/:path*",
        destination: `${
          process.env.NEXT_PUBLIC_MILOQ_FRONTEND_URL || "http://localhost:8080"
        }/assets/:path*`,
      },
      // Miloq logo files
      {
        source: "/Logo-bg-removed.png",
        destination: `${
          process.env.NEXT_PUBLIC_MILOQ_FRONTEND_URL || "http://localhost:8080"
        }/Logo-bg-removed.png`,
      },
      {
        source: "/Logo.png",
        destination: `${
          process.env.NEXT_PUBLIC_MILOQ_FRONTEND_URL || "http://localhost:8080"
        }/Logo.png`,
      },
      // Miloq frontend rewrites
      {
        source: "/miloq-app",
        destination: `${
          process.env.NEXT_PUBLIC_MILOQ_FRONTEND_URL || "http://localhost:8080"
        }/`,
      },
      {
        source: "/miloq-app/:path*",
        destination: `${
          process.env.NEXT_PUBLIC_MILOQ_FRONTEND_URL || "http://localhost:8080"
        }/:path*`,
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

export default withBundleAnalyzer(nextConfig);
