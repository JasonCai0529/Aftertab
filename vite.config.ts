import { defineConfig, loadEnv, type Connect, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { POST as scan } from "./api/scan";

/**
 * Serves the Vercel Functions in api/ from the dev and preview servers too, so receipt
 * scanning works locally (with ANTHROPIC_API_KEY in .env.local) and in the end-to-end tests.
 */
function apiRoutes(): Plugin {
  const handle: Connect.NextHandleFunction = async (req, res, next) => {
    if (req.url?.split("?")[0] !== "/api/scan") return next();
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const request = new Request(`http://${req.headers.host ?? "localhost"}${req.url}`, {
        method: req.method,
        headers: Object.entries(req.headers).flatMap(([k, v]) => (typeof v === "string" ? [[k, v] as [string, string]] : [])),
        body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
      });
      const response =
        req.method === "POST" ? await scan(request) : new Response(JSON.stringify({ error: "Use POST." }), { status: 405 });
      res.statusCode = response.status;
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      next(err);
    }
  };
  return {
    name: "aftertab-api",
    configureServer: (server) => void server.middlewares.use(handle),
    configurePreviewServer: (server) => void server.middlewares.use(handle),
  };
}

export default defineConfig(({ mode }) => {
  // Server-side settings for api/ (never sent to the browser: they have no VITE_ prefix).
  const env = loadEnv(mode, process.cwd(), "");
  for (const key of ["ANTHROPIC_API_KEY", "FIREBASE_PROJECT_ID", "VITE_FIREBASE_PROJECT_ID"]) {
    if (process.env[key] === undefined && env[key] !== undefined) process.env[key] = env[key];
  }

  return {
    plugins: [react(), apiRoutes()],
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
  };
});
