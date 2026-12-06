import { config as loadEnv } from "dotenv";
import type { NextConfig } from "next";

loadEnv({ path: "../../.env", quiet: true });

const nextConfig: NextConfig = {
  transpilePackages: ["@playgrounds/db", "@playgrounds/shared"],
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;
