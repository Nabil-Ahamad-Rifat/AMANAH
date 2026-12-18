import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  async headers() {
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
    ];

    if (
      process.env.NODE_ENV === "production" &&
      process.env.HSTS_ENABLED === "true"
    ) {
      const appOrigin = process.env.APP_ORIGIN;
      const validHttpsOrigin =
        appOrigin?.startsWith("https://") &&
        URL.canParse(appOrigin) &&
        new URL(appOrigin).origin === appOrigin;

      if (!validHttpsOrigin) {
        throw new Error("HSTS_ENABLED requires an HTTPS APP_ORIGIN");
      }

      securityHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      });
    }

    return [{ source: "/:path*", headers: securityHeaders }];
  },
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
