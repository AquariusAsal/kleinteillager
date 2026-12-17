import { defineConfig } from "vite";
import { mockApi } from "./mock/mockServer";

// Standard ("npm run dev"): Anfragen an /api/... gehen an das echte Backend
// (ASP.NET Core, Ordner backend/), das unter BACKEND_URL laufen muss.
//
// Ohne Backend: "npm run dev:mock" startet Vite im Modus "mock".
// Dann beantwortet der Mock-Server alle Anfragen direkt im Vite-Entwicklungsserver.
const BACKEND_URL = "http://localhost:5080";

export default defineConfig(({ mode }) => {
  const useMock = mode === "mock";
  return {
    plugins: useMock ? [mockApi()] : [],
    server: {
      host: true, // im Netzwerk erreichbar (z. B. vom Touch-Display aus)
      proxy: useMock
        ? undefined
        : {
            "/api": {
              target: BACKEND_URL,
              // Läuft das Backend nicht, eine verständliche Meldung statt "Serverfehler 500" anzeigen
              configure: (proxy) => {
                proxy.on("error", (_fehler, _req, res) => {
                  if (!("writeHead" in res) || res.headersSent) return;
                  res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
                  res.end(
                    JSON.stringify({
                      ok: false,
                      meldung: `Backend nicht erreichbar (${BACKEND_URL}). Läuft "dotnet run" in backend/Kleinteilelager.Api?`,
                    }),
                  );
                });
              },
            },
          },
    },
  };
});
