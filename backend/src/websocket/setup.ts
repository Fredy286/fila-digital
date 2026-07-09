// backend/src/websocket/setup.ts
// Configuración de Socket.IO para eventos en tiempo real

import { Server as SocketIOServer } from "socket.io";
import { FastifyInstance } from "fastify";
import pino from "pino";
import { prisma } from "../lib/prisma";

const logger = pino();

interface ConnectedUser {
  userId: string;
  rol: string;
  sedeId: string;
  conectadoEn: Date;
}

const usuariosConectados = new Map<string, ConnectedUser>();

export async function setupWebSocket(
  io: SocketIOServer,
  fastify: FastifyInstance
) {
  /**
   * Middleware de Socket.IO: Validar JWT
   */
  io.use((socket, next) => {
    const token = socket.handshake.auth.token;

    if (!token) {
      // Permitir conexión sin auth para pantalla TV pública
      socket.data.tipo = "publico";
      return next();
    }

    try {
      const decoded = fastify.jwt.verify(token) as any;
      socket.data.usuarioId = decoded.sub;
      socket.data.email = decoded.email;
      socket.data.rol = decoded.rol;
      socket.data.sedeId = decoded.sedeId;
      socket.data.tipo = "autenticado";
      return next();
    } catch (error) {
      logger.warn("Token JWT inválido en WebSocket");
      socket.data.tipo = "publico";
      return next();
    }
  });

  /**
   * Eventos de conexión
   */
  io.on("connection", (socket) => {
    logger.info(
      `🔌 Cliente conectado: ${socket.id} (${socket.data.tipo})`
    );

    // Si es usuario autenticado, registrarlo
    if (socket.data.tipo === "autenticado") {
      usuariosConectados.set(socket.id, {
        userId: socket.data.usuarioId,
        rol: socket.data.rol,
        sedeId: socket.data.sedeId,
        conectadoEn: new Date(),
      });

      // Unirse a salas
      socket.join(`sede:${socket.data.sedeId}`); // Sala por sede
      socket.join(`usuario:${socket.data.usuarioId}`); // Sala individual

      // Si es de admisiones, unirse a salas por módulo
      if (
        socket.data.rol === "ADMISIONES" ||
        socket.data.rol === "COORDINADOR_SEDE"
      ) {
        socket.join(`admisiones:${socket.data.sedeId}`);
      }

      // Si es consultorio, esperar que se registre
      if (socket.data.rol === "CONSULTORIO") {
        socket.join(`consultorio:${socket.data.sedeId}`);
      }

      logger.info(
        `👤 Usuario ${socket.data.email} (${socket.data.rol}) conectado a sede ${socket.data.sedeId}`
      );
    } else {
      // Usuario público (probablemente pantalla TV)
      socket.join("publico");
    }

    // ========================================================================
    // EVENTOS DE ADMISIONES
    // ========================================================================

    /**
     * cliente emite: "admisiones:registrar-modulo"
     * Se registra a una sala de módulo específico
     */
    socket.on("admisiones:registrar-modulo", (data: { modulo_id: string }) => {
      if (socket.data.rol !== "ADMISIONES") {
        logger.warn(
          `Intento no autorizado de registrarse en módulo: ${socket.id}`
        );
        return;
      }

      socket.join(`modulo:${data.modulo_id}`);
      logger.info(
        `📌 Funcionario de admisiones registrado en módulo ${data.modulo_id}`
      );

      // Notificar a otros que hay nuevo funcionario
      io.to(`modulo:${data.modulo_id}`).emit("modulo:funcionario-conectado", {
        modulo_id: data.modulo_id,
        usuario: socket.data.email,
        timestamp: new Date(),
      });
    });

    /**
     * cliente emite: "admisiones:solicitar-cola"
     * Enviar cola actual a este cliente
     */
    socket.on("admisiones:solicitar-cola", async () => {
      // Backend emite evento de cola, no necesita respuesta del servidor
      socket.emit("cola:actualizada", {
        tipo: "cola:actualizada",
        timestamp: new Date(),
      });
    });

    // ========================================================================
    // EVENTOS DE CONSULTORIO
    // ========================================================================

    /**
     * cliente emite: "consultorio:registrar"
     * Se registra a un consultorio específico
     */
    socket.on(
      "consultorio:registrar",
      (data: { consultorio_id: string }) => {
        if (socket.data.rol !== "CONSULTORIO") {
          logger.warn(
            `Intento no autorizado de registrarse en consultorio: ${socket.id}`
          );
          return;
        }

        socket.join(`consultorio:${data.consultorio_id}`);
        logger.info(
          `🏥 Consultorio ${data.consultorio_id} registrado con ${socket.id}`
        );
      }
    );

    // ========================================================================
    // EVENTOS DE PANTALLA TV
    // ========================================================================

    /**
     * cliente emite: "tv:conectar"
     * Se registra como pantalla TV para una sede. El token de sesión TV se
     * valida contra la BD: solo un token activo y vigente de ESA sede une el
     * socket a las salas tv:{sede} y sede:{sede} (aislamiento entre sedes).
     */
    socket.on("tv:conectar", async (data: { token: string; sede_id: string }) => {
      try {
        if (!data?.token || !data?.sede_id) return;
        const sesion = await prisma.sesionTV.findUnique({
          where: { token: data.token },
        });
        const valida =
          !!sesion &&
          sesion.activo &&
          sesion.sede_id === data.sede_id &&
          (!sesion.expira_en || sesion.expira_en >= new Date());
        if (!valida) {
          logger.warn(`📺 tv:conectar rechazado para sede ${data.sede_id} (token inválido)`);
          return;
        }

        socket.join(`tv:${data.sede_id}`);
        // La TV también necesita los eventos generales de la sede
        // (turno:estado_cambio) para refrescar sus paneles.
        socket.join(`sede:${data.sede_id}`);
        logger.info(`📺 Pantalla TV conectada para sede ${data.sede_id}`);

        // Confirmar al cliente
        socket.emit("tv:conectado", {
          tipo: "tv:conectado",
          timestamp: new Date(),
        });
      } catch (error) {
        logger.error({ err: error }, "Error validando tv:conectar");
      }
    });

    /**
     * cliente emite: "join:sede"
     * Solo usuarios AUTENTICADOS de esa sede (o SUPERADMIN) pueden unirse a la
     * sala sede:{id}. La pantalla TV pública se une vía tv:conectar (validado
     * por token). Esto evita que un cliente cualquiera espíe otra sede.
     */
    socket.on("join:sede", (sedeId: string) => {
      if (!sedeId) return;
      const esAutenticado = socket.data.tipo === "autenticado";
      const autorizado =
        esAutenticado &&
        (socket.data.rol === "SUPERADMIN" || socket.data.sedeId === sedeId);
      if (!autorizado) {
        logger.warn(`📡 join:sede rechazado para ${socket.id} (sede ${sedeId})`);
        return;
      }
      socket.join(`sede:${sedeId}`);
      logger.info(`📡 Cliente ${socket.id} unido a sede ${sedeId}`);
    });

    // ========================================================================
    // EVENTOS DE LATENCIA Y SINCRONIZACIÓN
    // ========================================================================

    /**
     * cliente emite: "ping"
     * Medir latencia
     */
    socket.on("ping", () => {
      socket.emit("pong", { timestamp: Date.now() });
    });

    /**
     * cliente emite: "solicitar-estado"
     * Solicitar estado actual del sistema
     */
    socket.on("solicitar-estado", async () => {
      // El cliente solicita el estado actual
      // El servidor debería responder con una emisión específica
      socket.emit("estado:actual", {
        tipo: "estado:actual",
        timestamp: new Date(),
        conectados: {
          total: io.engine.clientsCount,
          por_sede: Object.fromEntries(
            Array.from(usuariosConectados.values()).reduce((acc, user) => {
              const key = user.sedeId;
              acc.set(key, (acc.get(key) || 0) + 1);
              return acc;
            }, new Map())
          ),
        },
      });
    });

    // ========================================================================
    // DESCONEXIÓN
    // ========================================================================

    socket.on("disconnect", () => {
      usuariosConectados.delete(socket.id);
      logger.info(`🔌 Cliente desconectado: ${socket.id}`);

      // Notificar a otras salas que se desconectó
      if (socket.data.tipo === "autenticado") {
        io.to(`sede:${socket.data.sedeId}`).emit("usuario:desconectado", {
          usuario_id: socket.data.usuarioId,
          email: socket.data.email,
          timestamp: new Date(),
        });
      }
    });

    socket.on("error", (error) => {
      logger.error(
        {
          socketId: socket.id,
          error: error.message,
        },
        "Error en WebSocket"
      );
    });
  });

  /**
   * EVENTOS EMITIDOS POR EL BACKEND
   * (Llamados desde los servicios cuando ocurren cambios)
   */

  logger.info("✅ WebSocket configurado correctamente");

  return {
    emitirTurnoNuevo: (sedeId: string, turno: any) => {
      io.to(`sede:${sedeId}`).emit("turno:nuevo", {
        tipo: "turno:nuevo",
        sedeId,
        data: turno,
        timestamp: new Date(),
        source: "backend",
      });
    },

    emitirTurnoLlamado: (sedeId: string, turno: any) => {
      io.to(`sede:${sedeId}`).emit("turno:llamado", {
        tipo: "turno:llamado",
        sedeId,
        data: turno,
        timestamp: new Date(),
        source: "backend",
      });

      // También emitir a TV
      io.to(`tv:${sedeId}`).emit("tv:llamado", {
        codigo_turno: turno.codigo_turno,
        destino: "CONSULTORIO", // o MÓDULO
        timestamp: new Date(),
      });
    },

    emitirTurnoEstadoCambio: (sedeId: string, turno: any) => {
      io.to(`sede:${sedeId}`).emit("turno:estado_cambio", {
        tipo: "turno:estado_cambio",
        sedeId,
        data: turno,
        timestamp: new Date(),
        source: "backend",
      });
    },

    emitirColaActualizada: (sedeId: string, moduloId?: string) => {
      const target = moduloId ? `modulo:${moduloId}` : `sede:${sedeId}`;
      io.to(target).emit("cola:actualizada", {
        tipo: "cola:actualizada",
        sedeId,
        timestamp: new Date(),
        source: "backend",
      });
    },

    emitirKPIActualizado: (sedeId: string, kpi: any) => {
      io.to(`admisiones:${sedeId}`).emit("kpi:actualizado", {
        tipo: "kpi:actualizado",
        sedeId,
        data: kpi,
        timestamp: new Date(),
        source: "backend",
      });
    },

    emitirAlerta: (sedeId: string, alerta: any) => {
      io.to(`sede:${sedeId}`).emit("alerta", {
        tipo: "alerta",
        sedeId,
        data: alerta,
        timestamp: new Date(),
        source: "backend",
      });
    },

    obtenerConectados: () => {
      return Array.from(usuariosConectados.values());
    },
  };
}
