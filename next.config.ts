import type { NextConfig } from "next";
import { staticSecurityHeaders } from "./src/shared/security/headers";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // O proxy não roda em /api (matcher), então os headers que não dependem de nonce vêm daqui.
  async headers() {
    const headers = Object.entries(staticSecurityHeaders()).map(([key, value]) => ({ key, value }));
    return [{ source: "/:path*", headers }];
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
