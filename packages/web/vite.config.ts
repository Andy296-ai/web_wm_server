import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const serverPort = Number(process.env["PORT"] ?? 4000);

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: `http://localhost:${serverPort}`,
        changeOrigin: true,
      },
      "/ws": {
        target: `ws://localhost:${serverPort}`,
        ws: true,
      },
    },
  },
});
