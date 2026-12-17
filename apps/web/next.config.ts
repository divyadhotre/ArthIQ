import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@arthiq/api-client",
    "@arthiq/design-tokens",
    "@arthiq/shared-types",
  ],
};

export default nextConfig;
