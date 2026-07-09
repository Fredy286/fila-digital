// backend/src/routes/configuracion.ts
// Rutas de configuración de sede

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { AuditLogService } from "../services/auditLogService";
import { prisma } from "../lib/prisma";
import { ClasificadorTurno } from "../services/clasificadorTurno";
import { requireSedeAccess } from "../middleware";

export async function configRouter(fastify: FastifyInstance) {
  /**
   * GET /api/config/:sedeId/estado-atencion
   * Indica si la sede está atendiendo ahora mismo (horario + días). PÚBLICO:
   * lo usa el formulario del paciente para bloquearse fuera de horario.
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId/estado-atencion",
    async (request, reply) => {
      try {
        const sedeId = request.params.sedeId;
        const abierto = await ClasificadorTurno.verificarSistemaAbierto(sedeId);

        const configs = await prisma.configuracionSede.findMany({ where: { sede_id: sedeId } });
        const map: Record<string, string> = {};
        for (const c of configs) map[c.clave] = c.valor;

        let dias: string[] = [];
        try {
          dias = map["dias_atencion"] ? JSON.parse(map["dias_atencion"]) : [];
        } catch {
          dias = [];
        }

        return reply.code(200).send({
          success: true,
          data: {
            abierto,
            horario_inicio: map["horario_inicio"] || map["horario_apertura"] || "07:00",
            horario_fin: map["horario_fin"] || map["horario_cierre"] || "18:00",
            dias_atencion: dias,
          },
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );
  /**
   * GET /api/config/:sedeId
   * Obtener toda la configuración de una sede
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const configuraciones = await prisma.configuracionSede.findMany({
          where: { sede_id: request.params.sedeId },
        });

        const config: Record<string, any> = {};

        for (const conf of configuraciones) {
          let valor: any = conf.valor;

          if (conf.tipo === "INTEGER") {
            valor = parseInt(conf.valor, 10);
          } else if (conf.tipo === "BOOLEAN") {
            valor = conf.valor === "true";
          } else if (conf.tipo === "JSON") {
            try {
              valor = JSON.parse(conf.valor);
            } catch {
              valor = conf.valor;
            }
          }

          config[conf.clave] = {
            valor,
            tipo: conf.tipo,
          };
        }

        return reply.code(200).send({
          success: true,
          data: config,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/config/:sedeId/:clave
   * Obtener una configuración específica
   */
  fastify.get<{ Params: { sedeId: string; clave: string } }>(
    "/:sedeId/:clave",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const config = await prisma.configuracionSede.findUnique({
          where: {
            sede_id_clave: {
              sede_id: request.params.sedeId,
              clave: request.params.clave,
            },
          },
        });

        if (!config) {
          return reply.code(404).send({
            success: false,
            error: {
              code: "NOT_FOUND",
              message: "Configuración no encontrada",
            },
            timestamp: new Date(),
          });
        }

        let valor: any = config.valor;
        if (config.tipo === "INTEGER") {
          valor = parseInt(config.valor, 10);
        } else if (config.tipo === "BOOLEAN") {
          valor = config.valor === "true";
        } else if (config.tipo === "JSON") {
          try {
            valor = JSON.parse(config.valor);
          } catch {
            valor = config.valor;
          }
        }

        return reply.code(200).send({
          success: true,
          data: { clave: config.clave, valor, tipo: config.tipo },
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * PATCH /api/config/:sedeId/:clave
   * Actualizar una configuración
   * Requiere rol COORDINADOR_SEDE o SUPERADMIN
   */
  fastify.patch<{ Params: { sedeId: string; clave: string }; Body: any }>(
    "/:sedeId/:clave",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;
        const usuarioId = request.user.sub;

        // Verificar rol
        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error("Solo coordinadores pueden cambiar configuración");
        }

        const { valor, tipo } = request.body as any;

        if (!valor) {
          throw new Error("Valor requerido");
        }

        // Validar tipo si se especifica
        const tipoFinal = tipo || "STRING";

        let valorFinal = valor;
        if (tipoFinal === "INTEGER") {
          valorFinal = String(parseInt(String(valor), 10));
        } else if (tipoFinal === "BOOLEAN") {
          valorFinal = String(valor === true || valor === "true");
        } else if (tipoFinal === "JSON") {
          valorFinal = JSON.stringify(valor);
        }

        const config = await prisma.configuracionSede.upsert({
          where: {
            sede_id_clave: {
              sede_id: request.params.sedeId,
              clave: request.params.clave,
            },
          },
          create: {
            sede_id: request.params.sedeId,
            clave: request.params.clave,
            valor: valorFinal,
            tipo: tipoFinal,
            actualizado_por: usuarioId,
          },
          update: {
            valor: valorFinal,
            tipo: tipoFinal,
            actualizado_por: usuarioId,
            actualizado_en: new Date(),
          },
        });

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: request.params.sedeId,
          accion: "CONFIG_ACTUALIZADA",
          entidad: "configuracion",
          entidad_id: config.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "PATCH",
          endpoint_api: "/api/config/:sedeId/:clave",
          status_respuesta: 200,
          datos_despues: {
            clave: config.clave,
            valor: config.valor,
          },
        });

        // Emitir evento
        const io = (fastify as any).io;
        io.to(`sede:${request.params.sedeId}`).emit("config:actualizada", {
          tipo: "config:actualizada",
          sedeId: request.params.sedeId,
          data: {
            clave: config.clave,
            valor: config.valor,
          },
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: config,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/config/:sedeId/cerrar-sistema
   * Cerrar sistema manualmente (coordinador)
   */
  fastify.post<{ Params: { sedeId: string } }>(
    "/:sedeId/cerrar-sistema",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;
        const usuarioId = request.user.sub;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error(
            "Solo coordinadores pueden cerrar el sistema"
          );
        }

        // Crear/actualizar configuración
        await prisma.configuracionSede.upsert({
          where: {
            sede_id_clave: {
              sede_id: request.params.sedeId,
              clave: "sistema_cerrado_manual",
            },
          },
          create: {
            sede_id: request.params.sedeId,
            clave: "sistema_cerrado_manual",
            valor: String(new Date().toISOString()),
            tipo: "STRING",
            actualizado_por: usuarioId,
          },
          update: {
            valor: String(new Date().toISOString()),
            actualizado_por: usuarioId,
          },
        });

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: request.params.sedeId,
          accion: "SISTEMA_CERRADO_MANUAL",
          entidad: "sede",
          entidad_id: request.params.sedeId,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/config/:sedeId/cerrar-sistema",
          status_respuesta: 200,
        });

        // Emitir evento
        const io = (fastify as any).io;
        io.to(`sede:${request.params.sedeId}`).emit("sistema:cerrado", {
          tipo: "sistema:cerrado",
          sedeId: request.params.sedeId,
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          message: "Sistema cerrado manualmente",
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/config/:sedeId/abrir-sistema
   * Abrir sistema (coordinador)
   */
  fastify.post<{ Params: { sedeId: string } }>(
    "/:sedeId/abrir-sistema",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;
        const usuarioId = request.user.sub;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error("Solo coordinadores pueden abrir el sistema");
        }

        // Limpiar configuración de cierre
        await prisma.configuracionSede.deleteMany({
          where: {
            sede_id: request.params.sedeId,
            clave: "sistema_cerrado_manual",
          },
        });

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: request.params.sedeId,
          accion: "SISTEMA_ABIERTO",
          entidad: "sede",
          entidad_id: request.params.sedeId,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/config/:sedeId/abrir-sistema",
          status_respuesta: 200,
        });

        // Emitir evento
        const io = (fastify as any).io;
        io.to(`sede:${request.params.sedeId}`).emit("sistema:abierto", {
          tipo: "sistema:abierto",
          sedeId: request.params.sedeId,
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          message: "Sistema abierto",
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );
}

