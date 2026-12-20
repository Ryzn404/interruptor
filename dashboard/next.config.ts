import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Impede o `next dev` de gerar/atualizar o AGENTS.md sozinho.
  agentRules: false,
  experimental: { agentUpgrade: false },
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
