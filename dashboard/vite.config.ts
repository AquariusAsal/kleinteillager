import { defineConfig } from "vite";
import { mockApi } from "./mock/mockServer";

// Solange es noch kein echtes Backend gibt, beantwortet der Mock-Server
// alle Anfragen an /api/... direkt im Vite-Entwicklungsserver.
//
// Sobald das Backend (z. B. FastAPI auf dem Raspberry Pi) läuft:
//   1. USE_MOCK auf false setzen
//   2. BACKEND_URL auf die Adresse des Backends setzen
const USE_MOCK = true;
const BACKEND_URL = "http://localhost:8000";

export default defineConfig({
  plugins: USE_MOCK ? [mockApi()] : [],
  server: {
    host: true, // im Netzwerk erreichbar (z. B. vom Touch-Display aus)
    proxy: USE_MOCK ? undefined : { "/api": BACKEND_URL },
  },
});
