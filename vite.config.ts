import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  // Pre-bundle up front so the dev server doesn't reload the page the first time you open it.
  optimizeDeps: {
    include: ["react", "react-dom/client", "react-router-dom", "firebase/app", "firebase/auth", "firebase/firestore"],
  },
  build: {
    target: "es2022",
    sourcemap: true,
    // Firebase is most of the weight; keep it (and React) in their own long-cached chunks.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/@firebase/") || id.includes("node_modules/firebase/")) return "firebase";
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return "react";
        },
      },
    },
  },
});
