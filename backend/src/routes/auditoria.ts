// backend/src/routes/auditoria.ts
// Rutas de auditoría y cumplimiento HABEAS DATA

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { AuditLogService } from "../services/auditLogService";
import { prisma } from "../lib/prisma";
import { requireSedeAccess } from "../middleware";

export async function auditRouter(fastify: FastifyInstance) {
  /**
   * GET /api/auditoria/:sedeId/logs
   * Obtener logs de auditoría de una sede
   * Solo coordinadores y superadmin
   */
  fastify.get<{
    Params: { sedeId: string };
    Querystring: { pagina?: string; por_pagina?: string; accion?: string };
  }>(
    "/:sedeId/logs",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error("No tiene permiso para ver auditoría");
        }

        const pagina = Math.max(1, parseInt(request.query.pagina || "1", 10));
        const porPagina = Math.min(
          100,
          parseInt(request.query.por_pagina || "50", 10)
        );

        const where: any = { sede_id: request.params.sedeId };

        if (request.query.accion) {
          where.accion = { contains: request.query.accion };
        }

        const total = await prisma.auditLog.count({ where });
        const logs = await prisma.auditLog.findMany({
          where,
          include: {
            usuario: { select: { nombre: true, email: true } },
          },
          orderBy: { timestamp: "desc" },
          skip: (pagina - 1) * porPagina,
          take: porPagina,
        });

        const logsDTO = logs.map((log) => ({
          id: log.id,
          timestamp: log.timestamp,
          accion: log.accion,
          usuario: log.usuario?.nombre || "Sistema",
          entidad: log.entidad,
          ip_origen: log.ip_origen,
          resultado: log.status_respuesta ? "Exitoso" : "Error",
        }));

        return reply.code(200).send({
          success: true,
          data: {
            logs: logsDTO,
            paginacion: {
              pagina,
              por_pagina: porPagina,
              total,
              total_paginas: Math.ceil(total / porPagina),
            },
          },
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/auditoria/:sedeId/turno/:turnoId
   * Obtener historial completo de auditoría de un turno
   */
  fastify.get<{ Params: { sedeId: string; turnoId: string } }>(
    "/:sedeId/turno/:turnoId",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error("No tiene permiso para ver auditoría");
        }

        const historial = await AuditLogService.obtenerLogsPorTurno(
          request.params.turnoId
        );

        return reply.code(200).send({
          success: true,
          data: historial,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/auditoria/:sedeId/usuario/:usuarioId
   * Obtener historial de acciones de un usuario
   */
  fastify.get<{ Params: { sedeId: string; usuarioId: string } }>(
    "/:sedeId/usuario/:usuarioId",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error("No tiene permiso");
        }

        const logs = await AuditLogService.obtenerLogsPorUsuario(
          request.params.usuarioId,
          request.params.sedeId
        );

        return reply.code(200).send({
          success: true,
          data: logs,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/auditoria/:sedeId/reporte
   * Obtener reporte de cumplimiento HABEAS DATA
   */
  fastify.get<{
    Params: { sedeId: string };
    Querystring: { fecha_desde?: string; fecha_hasta?: string };
  }>(
    "/:sedeId/reporte",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error("No tiene permiso");
        }

        const fechaDesde = request.query.fecha_desde
          ? new Date(request.query.fecha_desde)
          : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // últimos 30 días

        const fechaHasta = request.query.fecha_hasta
          ? new Date(request.query.fecha_hasta)
          : new Date();

        const reporte = await AuditLogService.generarReporteCumplimiento(
          request.params.sedeId,
          fechaDesde,
          fechaHasta
        );

        return reply.code(200).send({
          success: true,
          data: {
            periodo: {
              desde: fechaDesde,
              hasta: fechaHasta,
            },
            reporte,
          },
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/auditoria/:sedeId/anomalias
   * Detectar accesos anómalos
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId/anomalias",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error("No tiene permiso");
        }

        const anomalias = await AuditLogService.detectarAnomalias(
          request.params.sedeId,
          5
        );

        return reply.code(200).send({
          success: true,
          data: {
            anomalias,
            total: anomalias.length,
            requiere_atencion: anomalias.length > 0,
          },
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/auditoria/:sedeId/exportar
   * Exportar logs en formato CSV (para cumplimiento)
   */
  fastify.post<{ Params: { sedeId: string } }>(
    "/:sedeId/exportar",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error("No tiene permiso");
        }

        const logs = await prisma.auditLog.findMany({
          where: { sede_id: request.params.sedeId },
          include: {
            usuario: { select: { nombre: true } },
          },
          orderBy: { timestamp: "desc" },
        });

        // Construir CSV
        const headers = [
          "Timestamp",
          "Usuario",
          "Acción",
          "Entidad",
          "IP",
          "Estado",
        ];
        const rows = logs.map((log) => [
          log.timestamp.toISOString(),
          log.usuario?.nombre || "Sistema",
          log.accion,
          log.entidad,
          log.ip_origen || "-",
          log.status_respuesta ? "Exitoso" : "Error",
        ]);

        const csv =
          headers.join(",") + "\n" + rows.map((row) => row.join(",")).join("\n");

        reply.header("Content-Type", "text/csv");
        reply.header(
          "Content-Disposition",
          `attachment; filename="auditoria-${request.params.sedeId}-${Date.now()}.csv"`
        );

        return reply.send(csv);
      } catch (error) {
        throw error;
      }
    }
  );
}

