import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
import nextConfig from "./next.config";

// Keep the existing Next.js workflow; this is the separate Workers build.
export default defineConfig({
  plugins: [
    vinext({
      nextConfig: {
        ...nextConfig,
        output: undefined,
        images: { ...nextConfig.images, unoptimized: true },
      },
    }),
    cloudflare({
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
      remoteBindings: false,
      containers: false,
      types: { generate: false },
    }),
  ],
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 5173, strictPort: true },
});
