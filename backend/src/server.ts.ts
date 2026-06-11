// backend/src/server.ts
// Punto de entrada del servidor Fastify con configuración completa

import Fastify from "fastify";
import fastifyJwt from "@fastify/jwt";
import fastifyCors from "@fastify/cors";
import fastifyRateLimit from "@fastify/rate-limit";
import { Server as SocketIOServer } from "socket.io";
import pino from "pino";
import { prisma } from "./lib/prisma";
import { setupWebSocket } from "./websocket/setup";
import { errorHandler } from "./middleware/errorHandler";
import { requestLogger } from "./middleware/requestLogger";
import { requestContext } from "./middleware/requestContext";
import { securityHeaders } from "./middleware/securityHeaders";

// ============================================================================
// LOGGER
// ============================================================================

const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  transport: {
    target: "pino-pretty",
    options: {
      colorize: true,
      singleLine: false,
      translateTime: "SYS:standard",
      ignore: "pid,hostname",
    },
  },
});

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

export async function createServer() {
  // Crear instancia de Fastify
  const fastify = Fastify({
    logger: logger,
    requestIdLogLabel: "req_id",
    disableRequestLogging: false, // Ya manejamos logs en middleware
    requestTimeout: 30000, // 30 segundos
    bodyLimit: 1048576, // 1MB
  });

  // ========================================================================
  // REGISTRO DE PLUGINS
  // ========================================================================

  // 1. JWT — Autenticación
  await fastify.register(fastifyJwt, {
    secret: process.env.JWT_SECRET || "dev-secret-change-in-production",
    sign: {
      expiresIn: process.env.JWT_ACCESS_TOKEN_EXPIRY || "900s", // 15 min
    },
  });

  // 2. CORS — Control de origen
  await fastify.register(fastifyCors, {
    origin: (process.env.CORS_ORIGINS || "http://localhost:3000").split(","),
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400, // 1 día
  });

  // 3. RATE LIMITING — Protección contra abuso
  await fastify.register(fastifyRateLimit, {
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || "100"),
    timeWindow: "15 minutes",
    cache: 10000,
    allowList: ["127.0.0.1"], // Localhost siempre permitido
    redis: process.env.REDIS_URL
      ? process.env.REDIS_URL
      : undefined,
  });

  // ========================================================================
  // MIDDLEWARE PERSONALIZADO
  // ========================================================================

  // Logs de request/response
  fastify.addHook("onRequest", requestLogger);

  // Contexto de request (usuario, sede, etc.)
  fastify.addHook("onRequest", requestContext);

  // Headers de seguridad
  fastify.addHook("onSend", securityHeaders);

  // ========================================================================
  // SOCKET.IO SETUP
  // ========================================================================

  const io = new SocketIOServer(fastify.server, {
    cors: {
      origin: (process.env.CORS_ORIGINS || "http://localhost:3000").split(
        ","
      ),
      credentials: true,
    },
    transports: ["websocket", "polling"],
    maxHttpBufferSize: 1e6,
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  // Inicializar WebSocket
  await setupWebSocket(io, fastify);

  // Adjuntar io a fastify para acceso desde rutas
  fastify.decorate("io", io);

  // ========================================================================
  // HEALTH CHECK
  // ========================================================================

  fastify.get("/health", async (request, reply) => {
    try {
      // Test de conexión a BD
      await prisma.$queryRaw`SELECT 1`;

      return {
        status: "ok",
        timestamp: new Date(),
        environment: process.env.NODE_ENV || "development",
        uptime: process.uptime(),
      };
    } catch (error) {
      reply.code(503).send({
        status: "error",
        message: "Database connection failed",
        timestamp: new Date(),
      });
    }
  });

  // ========================================================================
  // REGISTRO DE RUTAS
  // ========================================================================

  // Importar y registrar routers
  const { authRouter } = await import("./routes/auth");
  const { turnosRouter } = await import("./routes/turnos");
  const { admisionesRouter } = await import("./routes/admisiones");
  const { consultoriosRouter } = await import("./routes/consultorios");
  const { configRouter } = await import("./routes/configuracion");
  const { tvRouter } = await import("./routes/tv");
  const { auditRouter } = await import("./routes/auditoria");

  fastify.register(authRouter, { prefix: "/api/auth" });
  fastify.register(turnosRouter, { prefix: "/api/turnos" });
  fastify.register(admisionesRouter, { prefix: "/api/admisiones" });
  fastify.register(consultoriosRouter, { prefix: "/api/consultorios" });
  fastify.register(configRouter, { prefix: "/api/config" });
  fastify.register(tvRouter, { prefix: "/api/tv" });
  fastify.register(auditRouter, { prefix: "/api/auditoria" });

  // ========================================================================
  // MANEJO DE ERRORES
  // ========================================================================

  fastify.setErrorHandler(errorHandler);

  // ========================================================================
  // HOOKS DE CICLO DE VIDA
  // ========================================================================

  fastify.addHook("onClose", async (instance) => {
    logger.info("Cerrando servidor...");
    await prisma.$disconnect();
    io.close();
  });

  return { fastify, io, logger };
}

// ============================================================================
// INICIA EL SERVIDOR
// ============================================================================

async function start() {
  try {
    const { fastify, logger } = await createServer();

    const port = parseInt(process.env.BACKEND_PORT || "3001");
    const host = process.env.BACKEND_HOST || "0.0.0.0";

    await fastify.listen({ port, host });

    logger.info(`═══════════════════════════════════════════════════════════`);
    logger.info(`✅ Servidor Fila Digital iniciado`);
    logger.info(`═══════════════════════════════════════════════════════════`);
    logger.info(`🌐 URL: http://${host}:${port}`);
    logger.info(`📊 Health: http://${host}:${port}/health`);
    logger.info(`🔐 Entorno: ${process.env.NODE_ENV || "development"}`);
    logger.info(`⚡ Workers: ${process.env.WORKERS || "1"}`);
    logger.info(`═══════════════════════════════════════════════════════════`);
  } catch (err) {
    console.error("❌ Error al iniciar servidor:", err);
    process.exit(1);
  }
}

// Ejecutar si es el archivo principal
if (require.main === module) {
  start();
}

export default createServer;
