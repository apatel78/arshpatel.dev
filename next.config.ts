import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages that used to exist, in case someone has an old link.
  redirects: async () => [
    { source: "/skills", destination: "/", permanent: false },
    { source: "/projects", destination: "/#work", permanent: false },
  ],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        // This site can frame itself, since the game's bot check does.
        { key: "Content-Security-Policy", value: "base-uri 'self'; form-action 'self'; frame-ancestors 'self'" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
};

export default nextConfig;
