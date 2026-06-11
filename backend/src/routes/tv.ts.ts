// backend/src/routes/tv.ts
// Rutas para pantalla TV pública

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { prisma } from "../lib/prisma";
import crypto from "crypto";

export async function tvRouter(fastify: FastifyInstance) {
  /**
   * POST /api/tv/sesion
   * Crear nueva sesión de TV (coordinador)
   */
  fastify.post<{ Body: { sede_id: string } }>(
    "/sesion",
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const context = (request as any).context;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error(
            "Solo coordinadores pueden crear sesiones de TV"
          );
        }

        const { sede_id } = request.body;

        if (!sede_id) {
          throw new Error("sede_id requerido");
        }

        // Generar token seguro
        const token = crypto.randomBytes(32).toString("hex");

        const sesion = await prisma.sesionTV.create({
          data: {
            sede_id,
            token,
            activo: true,
          },
        });

        return reply.code(201).send({
          success: true,
          data: {
            id: sesion.id,
            token: sesion.token,
            url: `${process.env.FRONTEND_URL}/tv/${sesion.token}`,
            qr_url: `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(
              `${process.env.FRONTEND_URL}/tv/${sesion.token}`
            )}`,
          },
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/tv/:token
   * Obtener información de sesión TV (público)
   */
  fastify.get<{ Params: { token: string } }>(
    "/:token",
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const sesion = await prisma.sesionTV.findUnique({
          where: { token: request.params.token },
          include: { sede: true },
        });

        if (!sesion) {
          return reply.code(404).send({
            success: false,
            error: {
              code: "SESION_NO_VALIDA",
              message: "Token de sesión inválido",
            },
            timestamp: new Date(),
          });
        }

        if (!sesion.activo) {
          return reply.code(403).send({
            success: false,
            error: {
              code: "SESION_INACTIVA",
              message: "Esta sesión de TV ha sido desactivada",
            },
            timestamp: new Date(),
          });
        }

        // Actualizar último ping
        await prisma.sesionTV.update({
          where: { id: sesion.id },
          data: { ultimo_ping: new Date() },
        });

        return reply.code(200).send({
          success: true,
          data: {
            sede: {
              id: sesion.sede.id,
              nombre: sesion.sede.nombre,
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
   * GET /api/tv/:token/eventos
   * Obtener eventos recientes para la pantalla TV (public endpoint)
   * Se usa para que la TV sincronice su estado
   */
  fastify.get<{ Params: { token: string }; Querystring: { desde?: string } }>(
    "/:token/eventos",
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const sesion = await prisma.sesionTV.findUnique({
          where: { token: request.params.token },
        });

        if (!sesion || !sesion.activo) {
          return reply.code(401).send({
            success: false,
            error: {
              code: "SESION_INVALIDA",
              message: "Token inválido",
            },
            timestamp: new Date(),
          });
        }

        // Obtener últimos turnos llamados en la última media hora
        const desde = request.query.desde
          ? new Date(request.query.desde)
          : new Date(Date.now() - 30 * 60 * 1000);

        const eventos = await prisma.eventoTurno.findMany({
          where: {
            timestamp: { gte: desde },
            turno: {
              sede_id: sesion.sede_id,
              estado: "LLAMADO_CONSULTORIO",
            },
            tipo_evento: {
              in: ["TURNO_LLAMADO", "TURNO_COMPLETADO"],
            },
          },
          include: {
            turno: {
              select: {
                codigo_turno: true,
                paciente: { select: { nombre_completo: true } },
                consultorio: {
                  select: { nombre: true, numero: true },
                },
                modulo: { select: { numero: true } },
              },
            },
          },
          orderBy: { timestamp: "desc" },
          take: 50,
        });

        const eventosMapeados = eventos.map((e) => ({
          id: e.id,
          tipo: e.tipo_evento,
          timestamp: e.timestamp,
          turno: {
            codigo: e.turno.codigo_turno,
            paciente: e.turno.paciente.nombre_completo.split(" ")[0], // Solo primer nombre
          },
          destino: e.turno.consultorio?.nombre || `MÓDULO ${e.turno.modulo?.numero}`,
        }));

        return reply.code(200).send({
          success: true,
          data: eventosMapeados,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * DELETE /api/tv/:token
   * Desactivar sesión de TV (coordinador)
   */
  fastify.delete<{ Params: { token: string } }>(
    "/:token",
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const context = (request as any).context;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error(
            "Solo coordinadores pueden desactivar sesiones"
          );
        }

        const sesion = await prisma.sesionTV.findUnique({
          where: { token: request.params.token },
        });

        if (!sesion) {
          return reply.code(404).send({
            success: false,
            error: {
              code: "NOT_FOUND",
              message: "Sesión no encontrada",
            },
            timestamp: new Date(),
          });
        }

        const sesionActualizada = await prisma.sesionTV.update({
          where: { id: sesion.id },
          data: { activo: false },
        });

        // Emitir evento para desconectar TV
        const io = (fastify as any).io;
        io.to(`tv:${sesion.sede_id}`).emit("tv:desconectar", {
          tipo: "tv:desconectar",
          timestamp: new Date(),
        });

        return reply.code(200).send({
          success: true,
          message: "Sesión de TV desactivada",
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/tv/sesiones/:sedeId
   * Listar todas las sesiones de una sede (coordinador)
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/sesiones/:sedeId",
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const context = (request as any).context;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error("No tiene permiso");
        }

        const sesiones = await prisma.sesionTV.findMany({
          where: { sede_id: request.params.sedeId },
          orderBy: { creado_en: "desc" },
        });

        const sesionesDTO = sesiones.map((s) => ({
          id: s.id,
          token: s.token.substring(0, 8) + "...", // Mostrar parcial por seguridad
          activo: s.activo,
          creado_en: s.creado_en,
          ultimo_ping: s.ultimo_ping,
          estado: s.ultimo_ping
            ? Date.now() - s.ultimo_ping.getTime() < 60000
              ? "Conectada"
              : "Desconectada"
            : "Nunca conectada",
        }));

        return reply.code(200).send({
          success: true,
          data: sesionesDTO,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );
}
