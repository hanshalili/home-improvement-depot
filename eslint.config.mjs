import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
export default defineConfig([...nextVitals, ...nextTs, globalIgnores([".next/**", "**/.cloudflare/**", "**/.wrangler/**", ".vite/**", ".vinext/**", "dist/**", "node_modules/**", ".local/**", "storage/**", "data/source-pages/**", "test-results/**", "playwright-report/**"])]);
