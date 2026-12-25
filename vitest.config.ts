import { defineConfig } from "vitest/config";

// Kept apart from vite.config.ts so the tests run in plain Node, with no key and no network.
export default defineConfig({ test: { include: ["test/**/*.test.ts"] } });
