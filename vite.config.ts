import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the page runs on Vite and sends /api calls to the server that `npm run server` starts.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": { target: "http://localhost:8787", ws: true } } },
});
