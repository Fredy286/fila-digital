// backend/src/index.ts — Punto de entrada del servidor

import { createServer } from "./server";

const PORT = parseInt(process.env.PORT || "3001", 10);
const HOST = process.env.HOST || "0.0.0.0";

async function main() {
  try {
    const { fastify, logger } = await createServer();

    await fastify.listen({ port: PORT, host: HOST });

    logger.info(`Servidor corriendo en http://${HOST}:${PORT}`);
    logger.info(`Health check: http://localhost:${PORT}/health`);
    logger.info(`Entorno: ${process.env.NODE_ENV || "development"}`);
  } catch (err) {
    console.error("Error iniciando servidor:", err);
    process.exit(1);
  }
}

main();
