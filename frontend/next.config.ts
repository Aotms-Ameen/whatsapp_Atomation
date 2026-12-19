import type { NextConfig } from "next";

/**
 * Who may show these pages in a frame. The AOTMS WhatsApp app
 * (whatsapp.aotms.com) opens the automation screens under its own menu, so
 * aotms.com and its subdomains are allowed; every other site is refused,
 * which also stops click-jacking. A deployment that is framed from another
 * domain lists it, space separated, in EMBED_ALLOWED_ORIGINS.
 */
const frameAncestors = [
  "'self'",
  "https://aotms.com",
  "https://*.aotms.com",
  ...(process.env.EMBED_ALLOWED_ORIGINS ?? "")
    .split(/[\s,]+/)
    .map((origin) => origin.trim())
    .filter(Boolean),
].join(" ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors ${frameAncestors}`,
          },
        ],
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "whatsapp\\.aotms\\.com" }],
        headers: [{ key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" }],
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    /**
     * Avatar URLs come from the auth provider, not from us. Both hosts serve
     * fixed-size derivatives, so keeping them on the optimiser is worth the
     * allow-list entry.
     */
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/**" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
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
