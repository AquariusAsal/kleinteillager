import { defineConfig } from "vite";
import { mockApi } from "./mock/mockServer";

// Standard ("npm run dev"): Anfragen an /api/... gehen an das echte Backend
// (ASP.NET Core, Ordner backend/), das unter BACKEND_URL laufen muss.
//
// Ohne Backend: "npm run dev:mock" startet Vite im Modus "mock".
// Dann beantwortet der Mock-Server alle Anfragen direkt im Vite-Entwicklungsserver.
const BACKEND_URL = "http://localhost:8000";

export default defineConfig(({ mode }) => {
  const useMock = mode === "mock";
  return {
    plugins: useMock ? [mockApi()] : [],
    server: {
      host: true, // im Netzwerk erreichbar (z. B. vom Touch-Display aus)
      proxy: useMock ? undefined : { "/api": BACKEND_URL },
    },
  };
});
