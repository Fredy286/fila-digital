// backend/src/middleware/index.ts
// Middleware personalizado para Fastify

import { FastifyRequest, FastifyReply, FastifyError } from "fastify";
import pino from "pino";
import { ZodError } from "zod";
import { DomainError, ValidationError, RequestContext } from "../types";
import { AuditLogService } from "../services/auditLogService";

const logger = pino();

// ============================================================================
// ERROR HANDLER
// ============================================================================

/**
 * Manejo centralizado de errores
 * Convierte cualquier error a una respuesta JSON consistente
 */
export const errorHandler = async (
  error: FastifyError | DomainError | Error,
  request: FastifyRequest,
  reply: FastifyReply
) => {
  const requestId = request.id;
  const timestamp = new Date();

  // Log del error
  if (error instanceof DomainError) {
    logger.warn(
      { requestId, error: error.message, code: error.code },
      `❌ Business error: ${error.message}`
    );
  } else {
    logger.error(
      { requestId, error: error instanceof Error ? error.stack : error },
      `❌ Server error`
    );
  }

  // Auditar intento fallido si aplica
  try {
    const reqUser = request.user as any;
    if (reqUser && (request as any).requestCtx) {
      await AuditLogService.log({
        usuario_id: reqUser.sub,
        sede_id: (request as any).requestCtx?.sedeId,
        accion: "API_ERROR",
        entidad: request.url,
        entidad_id: requestId,
        ip_origen: request.ip,
        user_agent: request.headers["user-agent"],
        metodo_http: request.method,
        endpoint_api: request.url,
        status_respuesta: reply.statusCode,
        datos_despues: {
          error_code: error instanceof DomainError ? error.code : "INTERNAL_ERROR",
          error_message:
            error instanceof Error ? error.message : "Unknown error",
        },
      });
    }
  } catch (auditError) {
    logger.error({ err: auditError }, "Error escribiendo audit log");
  }

  // Construir respuesta
  let statusCode = 500;
  let errorCode = "INTERNAL_SERVER_ERROR";
  let errorMessage = "Error interno del servidor";
  let errorDetails: any = undefined;

  if (error instanceof DomainError) {
    statusCode = error.statusCode;
    errorCode = error.code;
    errorMessage = error.message;
    errorDetails = error.details;
  } else if (error instanceof ValidationError) {
    statusCode = 400;
    errorCode = "VALIDATION_ERROR";
    errorMessage = error.message;
    errorDetails = error.details;
  } else if (error instanceof ZodError) {
    statusCode = 400;
    errorCode = "VALIDATION_ERROR";
    const firstError = error.errors[0];
    const campo = firstError?.path?.join(".") || "campo";
    const mensajesCampo: Record<string, string> = {
      fecha_nacimiento: "La fecha de nacimiento no es válida",
      numero_documento: "El número de documento no es válido",
      tipo_documento: "El tipo de documento no es válido",
      nombre_completo: "El nombre completo es requerido",
      tipo_servicio: "El tipo de servicio no es válido",
      informacion_adicional: "La información adicional es demasiado larga (máx. 500 caracteres)",
    };
    errorMessage = mensajesCampo[campo] || `${campo}: ${firstError?.message || "valor inválido"}`;
    errorDetails = error.errors.map((e) => ({ campo: e.path.join("."), mensaje: e.message }));
  } else if ((error as any).statusCode) {
    statusCode = (error as any).statusCode;
    errorMessage = error.message;
  }

  // En desarrollo, incluir stack trace
  if (process.env.NODE_ENV === "development" && !(error instanceof DomainError)) {
    errorDetails = {
      ...errorDetails,
      stack: error instanceof Error ? error.stack : undefined,
    };
  }

  reply.code(statusCode).send({
    success: false,
    error: {
      code: errorCode,
      message: errorMessage,
      ...(errorDetails && { details: errorDetails }),
    },
    timestamp,
    requestId,
  });
};

// ============================================================================
// REQUEST LOGGER
// ============================================================================

/**
 * Log de entrada y salida de requests
 */
export const requestLogger = async (request: FastifyRequest) => {
  const logger = pino();

  // Log de entrada
  logger.debug(
    {
      method: request.method,
      url: request.url,
      ip: request.ip,
      userAgent: request.headers["user-agent"],
    },
    `→ ${request.method} ${request.url}`
  );

  // Hook para log de salida
  request.socket.once("finish", () => {
    const statusCode = request.socket.writable
      ? 200 // Aproximado, no es exacto
      : 500;

    logger.debug(
      {
        method: request.method,
        url: request.url,
        statusCode,
      },
      `← ${request.method} ${request.url} ${statusCode}`
    );
  });
};

// ============================================================================
// REQUEST CONTEXT
// ============================================================================

/**
 * Extrae el contexto del usuario del JWT y lo adjunta al request
 */
export const requestContext = async (request: FastifyRequest) => {
  try {
    // Intentar verificar JWT
    await request.jwtVerify();

    // Si llegó aquí, tiene token válido
    const jwtPayload = request.user as any;

    // Crear contexto
    const context: RequestContext = {
      usuarioId: jwtPayload.sub,
      email: jwtPayload.email,
      nombre: jwtPayload.nombre,
      sedeId: jwtPayload.sedeId,
      rol: jwtPayload.rol,
      permisos: jwtPayload.permisos || [],
      ipOrigen: request.ip,
    };

    // Adjuntar al request
    (request as any).requestCtx = context;
  } catch (error) {
    // No tiene token o token inválido — es normal para algunas rutas públicas
    // Se validará en cada ruta que lo requiera
    (request as any).requestCtx = undefined;
  }
};

// ============================================================================
// SECURITY HEADERS
// ============================================================================

/**
 * Adjunta headers de seguridad a todas las respuestas
 */
export const securityHeaders = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  // Prevenir clickjacking
  reply.header("X-Frame-Options", "DENY");

  // Prevenir MIME type sniffing
  reply.header("X-Content-Type-Options", "nosniff");

  // XSS protection
  reply.header("X-XSS-Protection", "1; mode=block");

  // CSP — Content Security Policy (restringido)
  reply.header(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'"
  );

  // Referrer Policy
  reply.header("Referrer-Policy", "strict-origin-when-cross-origin");

  // Permisos de características
  reply.header("Permissions-Policy", "geolocation=(), microphone=(), camera=()");

  // HSTS (solo en producción)
  if (process.env.NODE_ENV === "production") {
    reply.header(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains; preload"
    );
  }

  // Cache control
  if (reply.statusCode >= 400) {
    reply.header("Cache-Control", "no-cache, no-store, must-revalidate");
    reply.header("Pragma", "no-cache");
  }
};

// ============================================================================
// MIDDLEWARE DE AUTENTICACIÓN
// ============================================================================

/**
 * Middleware que requiere JWT válido
 */
export const requireAuth = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    await request.jwtVerify();

    // Verificar que hay contexto
    if (!(request as any).requestCtx) {
      throw new Error("No context found");
    }
  } catch (error) {
    reply.code(401).send({
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Token inválido o expirado",
      },
      timestamp: new Date(),
    });
  }
};

// ============================================================================
// MIDDLEWARE DE AUTORIZACIÓN
// ============================================================================

/**
 * Middleware que verifica permisos específicos
 */
export const requirePermission = (permission: string) => {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    await requireAuth(request, reply);

    const context = (request as any).requestCtx as RequestContext | undefined;

    if (!context) {
      return reply.code(401).send({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "No autenticado",
        },
        timestamp: new Date(),
      });
    }

    // Verificar permiso (simplificado)
    if (!context.permisos?.includes(permission) && context.rol !== "SUPERADMIN") {
      return reply.code(403).send({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: `No tiene permiso: ${permission}`,
        },
        timestamp: new Date(),
      });
    }
  };
};

// ============================================================================
// MIDDLEWARE DE SEDE
// ============================================================================

/**
 * Middleware que verifica que el usuario tiene acceso a la sede solicitada.
 * Lee el identificador de sede de params.sedeId, query.sedeId o query.sede_id.
 * Si la request no trae sede (p. ej. listados que usan la sede del contexto),
 * no bloquea: el handler debe usar context.sedeId como valor por defecto.
 */
export const requireSedeAccess = async (
  request: FastifyRequest,
  reply: FastifyReply
) => {
  await requireAuth(request, reply);
  if (reply.sent) return;

  const context = (request as any).requestCtx as RequestContext | undefined;
  const params = request.params as any;
  const query = request.query as any;
  const sedeId = params?.sedeId || query?.sedeId || query?.sede_id;

  if (!context) {
    return reply.code(401).send({
      success: false,
      error: { code: "UNAUTHORIZED", message: "No autenticado" },
      timestamp: new Date(),
    });
  }

  // Superadmin siempre tiene acceso
  if (context.rol === "SUPERADMIN") {
    return;
  }

  // Verificar que el usuario tiene acceso a esta sede
  if (sedeId && context.sedeId !== sedeId) {
    return reply.code(403).send({
      success: false,
      error: {
        code: "FORBIDDEN",
        message: "No tiene acceso a los datos de esta sede",
      },
      timestamp: new Date(),
    });
  }
};

/**
 * Verifica en el handler si el usuario puede operar sobre un recurso que
 * pertenece a `sedeId` (turno, consultorio, módulo, video, etc.).
 * SUPERADMIN accede a todo; el resto solo a recursos de su propia sede.
 */
export function sedeAutorizada(
  request: FastifyRequest,
  sedeId?: string | null
): boolean {
  const context = (request as any).requestCtx as RequestContext | undefined;
  if (!context) return false;
  if (context.rol === "SUPERADMIN") return true;
  return !!context.sedeId && !!sedeId && context.sedeId === sedeId;
}

/** Respuesta 403 estándar cuando el recurso pertenece a otra sede */
export function rechazarSedeAjena(reply: FastifyReply) {
  return reply.code(403).send({
    success: false,
    error: {
      code: "FORBIDDEN",
      message: "No tiene acceso a los datos de esta sede",
    },
    timestamp: new Date(),
  });
}

// ============================================================================
// MIDDLEWARE DE ROLES
// ============================================================================

/**
 * Middleware que requiere un rol específico
 */
export const requireRole = (rolesPermitidos: string[]) => {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    await requireAuth(request, reply);

    const context = (request as any).requestCtx as RequestContext | undefined;

    if (!context) {
      return reply.code(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "No autenticado" },
        timestamp: new Date(),
      });
    }

    // Superadmin siempre permitido
    if (context.rol === "SUPERADMIN") {
      return;
    }

    if (!rolesPermitidos.includes(context.rol || "")) {
      return reply.code(403).send({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: `Solo accesible para: ${rolesPermitidos.join(", ")}`,
        },
        timestamp: new Date(),
      });
    }
  };
};
