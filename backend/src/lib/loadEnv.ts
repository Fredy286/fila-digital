// backend/src/lib/loadEnv.ts
// Carga las variables de entorno desde backend/.env ANTES de inicializar
// cualquier otro módulo (Prisma, JWT, CORS, etc.).
//
// IMPORTANTE: este módulo debe importarse PRIMERO (antes que lib/prisma y server).
// Usa process.loadEnvFile (nativo de Node 20.12+), por lo que NO requiere la
// dependencia "dotenv". No sobreescribe variables ya presentes en el entorno
// (las del sistema/contenedor tienen prioridad sobre el archivo .env).

import { existsSync } from "fs";
import { resolve } from "path";

const candidatos = [
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), "backend/.env"),
  resolve(__dirname, "../../.env"),
];

try {
  const loadEnvFile = (process as any).loadEnvFile as
    | ((path?: string) => void)
    | undefined;

  if (typeof loadEnvFile === "function") {
    for (const ruta of candidatos) {
      if (existsSync(ruta)) {
        loadEnvFile(ruta);
        break;
      }
    }
  }
} catch {
  // En producción las variables pueden inyectarse desde el entorno del sistema
  // o el orquestador; si no hay archivo .env, se ignora silenciosamente.
}
