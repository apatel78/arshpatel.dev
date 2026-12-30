import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages that used to exist, in case someone has an old link.
  redirects: async () => [
    { source: "/skills", destination: "/", permanent: false },
    { source: "/projects", destination: "/#work", permanent: false },
  ],
};

export default nextConfig;
