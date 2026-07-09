// backend/src/server.ts
// Punto de entrada del servidor Fastify con configuración completa

import "./lib/loadEnv"; // DEBE ir primero: carga .env antes que cualquier otro módulo
import Fastify from "fastify";
import fastifyJwt from "@fastify/jwt";
import fastifyCors from "@fastify/cors";
import fastifyRateLimit from "@fastify/rate-limit";
import fastifyMultipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import path from "path";
import { Server as SocketIOServer } from "socket.io";
import { prisma } from "./lib/prisma";
import { setupWebSocket } from "./websocket/setup";
import {
  errorHandler,
  requestLogger,
  requestContext,
  securityHeaders,
} from "./middleware";

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

export async function createServer() {
  const fastify = Fastify({
    logger: {
      level: process.env.LOG_LEVEL || "info",
      transport:
        process.env.NODE_ENV === "development"
          ? {
              target: "pino-pretty",
              options: {
                colorize: true,
                translateTime: "SYS:standard",
                ignore: "pid,hostname",
              },
            }
          : undefined,
    },
    requestIdLogLabel: "req_id",
    requestTimeout: 30000,
    bodyLimit: 1048576,
  });

  // ========================================================================
  // REGISTRO DE PLUGINS
  // ========================================================================

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error(
      "JWT_SECRET no está configurado o es demasiado corto (mínimo 32 caracteres). " +
        "Defínalo en el archivo backend/.env o en las variables de entorno antes de iniciar el servidor."
    );
  }

  await fastify.register(fastifyJwt, {
    secret: jwtSecret,
    sign: {
      expiresIn: process.env.JWT_ACCESS_TOKEN_EXPIRY || "900s",
    },
  });

  // Decorator de autenticación disponible como onRequest hook
  fastify.decorate(
    "authenticate",
    async (request: import("fastify").FastifyRequest, reply: import("fastify").FastifyReply) => {
      try {
        await request.jwtVerify();
      } catch (err) {
        reply.code(401).send({ success: false, error: { code: "UNAUTHORIZED", message: "Token inválido o expirado" } });
      }
    }
  );

  await fastify.register(fastifyCors, {
    origin: (process.env.CORS_ORIGINS || "http://localhost:3000").split(","),
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  });

  await fastify.register(fastifyRateLimit, {
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || "100"),
    timeWindow: "15 minutes",
    cache: 10000,
    allowList: ["127.0.0.1"],
  });

  // Subida de archivos (videos de anuncios para TV)
  await fastify.register(fastifyMultipart, {
    limits: {
      fileSize: 100 * 1024 * 1024, // 100 MB por video
      files: 1,
    },
  });

  // Servir los videos subidos (nombres de archivo aleatorios, soporta Range
  // para que el <video> de la TV pueda buscar/reproducir en streaming)
  await fastify.register(fastifyStatic, {
    root: path.join(process.cwd(), "uploads"),
    prefix: "/uploads/",
    decorateReply: false,
  });

  // ========================================================================
  // MIDDLEWARE PERSONALIZADO
  // ========================================================================

  fastify.addHook("onRequest", requestLogger);
  fastify.addHook("onRequest", requestContext);
  fastify.addHook("onSend", securityHeaders);

  // ========================================================================
  // SOCKET.IO SETUP
  // ========================================================================

  const io = new SocketIOServer(fastify.server, {
    cors: {
      origin: (process.env.CORS_ORIGINS || "http://localhost:3000").split(","),
      credentials: true,
    },
    transports: ["websocket", "polling"],
    maxHttpBufferSize: 1e6,
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  await setupWebSocket(io, fastify);
  fastify.decorate("io", io);

  // ========================================================================
  // HEALTH CHECK
  // ========================================================================

  // Ruta pública para obtener la sede por defecto (usada por el formulario del paciente)
  fastify.get("/api/sede-default", async (_request, reply) => {
    const sede = await prisma.sede.findFirst({ where: { activo: true } });
    if (!sede) return reply.code(404).send({ success: false, error: "No hay sedes activas" });
    return reply.send({ success: true, data: { id: sede.id, nombre: sede.nombre } });
  });

  fastify.get("/health", async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return {
        status: "ok",
        timestamp: new Date(),
        environment: process.env.NODE_ENV || "development",
        uptime: process.uptime(),
      };
    } catch {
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

  const { authRouter } = await import("./routes/auth");
  const { turnosRouter } = await import("./routes/turnos");
  const { admisionesRouter } = await import("./routes/admisiones");
  const { consultoriosRouter } = await import("./routes/consultorios");
  const { configRouter } = await import("./routes/configuracion");
  const { tvRouter } = await import("./routes/tv");
  const { auditRouter } = await import("./routes/auditoria");
  const { adminRouter } = await import("./routes/admin");
  const { videosRouter } = await import("./routes/videos");

  fastify.register(authRouter, { prefix: "/api/auth" });
  fastify.register(turnosRouter, { prefix: "/api/turnos" });
  fastify.register(admisionesRouter, { prefix: "/api/admisiones" });
  fastify.register(consultoriosRouter, { prefix: "/api/consultorios" });
  fastify.register(configRouter, { prefix: "/api/config" });
  fastify.register(tvRouter, { prefix: "/api/tv" });
  fastify.register(auditRouter, { prefix: "/api/auditoria" });
  fastify.register(adminRouter, { prefix: "/api/admin" });
  fastify.register(videosRouter, { prefix: "/api/videos" });

  // ========================================================================
  // MANEJO DE ERRORES
  // ========================================================================

  fastify.setErrorHandler(errorHandler);

  fastify.addHook("onClose", async () => {
    fastify.log.info("Cerrando servidor...");
    await prisma.$disconnect();
    io.close();
  });

  return { fastify, io };
}

// ============================================================================
// INICIA EL SERVIDOR (cuando se llama directamente)
// ============================================================================

async function start() {
  try {
    const { fastify } = await createServer();

    const port = parseInt(process.env.PORT || process.env.BACKEND_PORT || "3001");
    const host = process.env.HOST || process.env.BACKEND_HOST || "0.0.0.0";

    await fastify.listen({ port, host });

    fastify.log.info(`Servidor Fila Digital iniciado en http://${host}:${port}`);
    fastify.log.info(`Health: http://${host}:${port}/health`);
  } catch (err) {
    console.error("Error al iniciar servidor:", err);
    process.exit(1);
  }
}

if (require.main === module) {
  start();
}

export default createServer;
