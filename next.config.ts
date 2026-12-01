import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Self-contained server folder for the Docker image (see Dockerfile)
  ...(process.env.BUILD_STANDALONE === "true" ? { output: "standalone" as const } : {}),
  images: {
    // Steam serves avatars and game art from several CDN hostnames (akamai, fastly, cloudflare…)
    remotePatterns: [
      { protocol: "https", hostname: "**.steamstatic.com" },
      { protocol: "https", hostname: "**.steamcommunity.com" },
      { protocol: "https", hostname: "**.steampowered.com" },
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // No framing anywhere except the Steam card endpoint, which Notion embeds in an iframe
      { source: "/((?!api/steam).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
    ];
  },
};

export default nextConfig;
