// backend/src/index.ts — Punto de entrada del servidor

import "./lib/loadEnv"; // DEBE ir primero: carga .env antes que cualquier otro módulo
import { createServer } from "./server";

const PORT = parseInt(process.env.PORT || "3001", 10);
const HOST = process.env.HOST || "0.0.0.0";

async function main() {
  try {
    const { fastify } = await createServer();

    await fastify.listen({ port: PORT, host: HOST });

    fastify.log.info(`Servidor corriendo en http://${HOST}:${PORT}`);
    fastify.log.info(`Health check: http://localhost:${PORT}/health`);
    fastify.log.info(`Entorno: ${process.env.NODE_ENV || "development"}`);
  } catch (err) {
    console.error("Error iniciando servidor:", err);
    process.exit(1);
  }
}

// Red de seguridad a nivel de proceso: registrar fallos no capturados para que
// no tumben el servidor silenciosamente.
process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason);
});
process.on("uncaughtException", (err) => {
  console.error("[uncaughtException]", err);
  process.exit(1);
});

main();
