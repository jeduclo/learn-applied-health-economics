import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // lesson notes and the data script are read from content/ at build time
  outputFileTracingIncludes: { "/**": ["./content/**/*"] },
};

export default nextConfig;
