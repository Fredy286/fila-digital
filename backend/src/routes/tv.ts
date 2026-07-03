// backend/src/routes/tv.ts
// Rutas para pantalla TV pública

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { prisma } from "../lib/prisma";
import crypto from "crypto";
import QRCode from "qrcode";

/** Devuelve las primeras 2 letras del primer nombre + asteriscos: "Pedro" → "Pe***" */
function mascararNombre(nombre: string): string {
  if (!nombre) return "";
  const primero = nombre.trim().split(" ")[0] || "";
  if (primero.length <= 2) return primero + "***";
  return primero.slice(0, 2) + "*".repeat(Math.min(primero.length - 2, 3));
}

/** Verifica que la sesión existe, está activa y no ha expirado */
function sesionEsValida(sesion: { activo: boolean; expira_en: Date | null } | null): boolean {
  if (!sesion || !sesion.activo) return false;
  if (sesion.expira_en && sesion.expira_en < new Date()) return false;
  return true;
}

export async function tvRouter(fastify: FastifyInstance) {
  /**
   * POST /api/tv/sesion
   * Crear nueva sesión de TV (coordinador)
   */
  fastify.post<{ Body: { sede_id: string } }>(
    "/sesion",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;

        if (
          context?.rol !== "COORDINADOR_SEDE" &&
          context?.rol !== "SUPERADMIN"
        ) {
          throw new Error(
            "Solo coordinadores pueden crear sesiones de TV"
          );
        }

        const { sede_id } = request.body as any;

        if (!sede_id) {
          throw new Error("sede_id requerido");
        }

        // Generar token seguro
        const token = crypto.randomBytes(32).toString("hex");
        const expira_en = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 horas

        const sesion = await prisma.sesionTV.create({
          data: {
            sede_id,
            token,
            activo: true,
            expira_en,
          },
        });

        const tvUrl = `${process.env.FRONTEND_URL}/tv/${sesion.token}`;
        const qrDataUrl = await QRCode.toDataURL(tvUrl, { width: 300 });

        return reply.code(201).send({
          success: true,
          data: {
            id: sesion.id,
            token: sesion.token,
            url: tvUrl,
            qr_url: qrDataUrl,
            expira_en: sesion.expira_en,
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
    async (request, reply) => {
      try {
        const sesion = await prisma.sesionTV.findUnique({
          where: { token: request.params.token },
          include: { sede: true },
        });

        if (!sesion) {
          return reply.code(404).send({
            success: false,
            error: { code: "SESION_NO_VALIDA", message: "Token de sesión inválido" },
            timestamp: new Date(),
          });
        }

        if (!sesion.activo) {
          return reply.code(403).send({
            success: false,
            error: { code: "SESION_INACTIVA", message: "Esta sesión de TV ha sido desactivada" },
            timestamp: new Date(),
          });
        }

        if (sesion.expira_en && sesion.expira_en < new Date()) {
          return reply.code(403).send({
            success: false,
            error: { code: "SESION_EXPIRADA", message: "Esta sesión de TV ha expirado. Genere una nueva desde el panel." },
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
    async (request, reply) => {
      try {
        const sesion = await prisma.sesionTV.findUnique({
          where: { token: request.params.token },
        });

        if (!sesionEsValida(sesion)) {
          return reply.code(401).send({
            success: false,
            error: { code: "SESION_INVALIDA", message: "Token inválido o sesión expirada" },
            timestamp: new Date(),
          });
        }
        const sesionValida = sesion!;

        // Obtener últimos turnos llamados en la última media hora
        const desde = request.query.desde
          ? new Date(request.query.desde)
          : new Date(Date.now() - 30 * 60 * 1000);

        const eventos = await prisma.eventoTurno.findMany({
          where: {
            timestamp: { gte: desde },
            turno: {
              sede_id: sesionValida.sede_id,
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
                  select: { nombre: true },
                },
                modulo: { select: { numero: true } },
              },
            },
          },
          orderBy: { timestamp: "desc" },
          take: 50,
        });

        const eventosMapeados = (eventos as any[]).map((e) => ({
          id: e.id,
          tipo: e.tipo_evento,
          timestamp: e.timestamp,
          turno: {
            codigo: e.turno?.codigo_turno ?? "",
            paciente: (e.turno?.paciente?.nombre_completo ?? "").split(" ")[0],
          },
          destino: e.turno?.consultorio?.nombre || `MÓDULO ${e.turno?.modulo?.numero ?? ""}`,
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
   * GET /api/tv/:token/estado-actual
   * Estado actual de la sede para recuperar TV tras refresco
   */
  fastify.get<{ Params: { token: string } }>(
    "/:token/estado-actual",
    async (request, reply) => {
      try {
        const sesion = await prisma.sesionTV.findUnique({
          where: { token: request.params.token },
        });

        if (!sesionEsValida(sesion)) {
          return reply.code(401).send({ success: false, error: { code: "SESION_INVALIDA", message: "Token inválido o sesión expirada" }, timestamp: new Date() });
        }

        const sedeId = sesion!.sede_id;

        // Turnos llamados (LLAMADO / LLAMADO_CONSULTORIO): permanecen en pantalla
        // hasta que el trabajador registre la llegada del paciente, y turnos
        // actualmente en admisiones (EN_ADMISIONES) o en consulta (EN_CONSULTA)
        const [llamados, enAdmisiones, enConsulta] = await Promise.all([
          prisma.turno.findMany({
            where: { sede_id: sedeId, estado: { in: ["LLAMADO", "LLAMADO_CONSULTORIO"] } },
            include: {
              paciente: { select: { nombre_completo: true } },
              consultorio: { select: { nombre: true } },
              modulo: { select: { nombre: true, numero: true } },
            },
            orderBy: { actualizado_en: "desc" },
          }),
          prisma.turno.findMany({
            where: { sede_id: sedeId, estado: "EN_ADMISIONES" },
            include: {
              paciente: { select: { nombre_completo: true } },
              modulo: { select: { nombre: true, numero: true } },
            },
            orderBy: { actualizado_en: "asc" },
          }),
          prisma.turno.findMany({
            where: { sede_id: sedeId, estado: "EN_CONSULTA" },
            include: {
              paciente: { select: { nombre_completo: true } },
              consultorio: { select: { nombre: true } },
            },
            orderBy: { tiempo_inicio_atencion: "asc" },
          }),
        ]);

        return reply.code(200).send({
          success: true,
          data: {
            llamados: llamados.map((t) => ({
              codigo_turno: t.codigo_turno,
              destino:
                t.estado === "LLAMADO_CONSULTORIO"
                  ? t.consultorio?.nombre || "CONSULTORIO"
                  : t.modulo?.nombre || "ADMISIONES",
              nombre_paciente: mascararNombre(t.paciente?.nombre_completo || ""),
              timestamp: t.actualizado_en,
            })),
            en_admisiones: enAdmisiones.map((t) => ({
              codigo_turno: t.codigo_turno,
              nombre_paciente: mascararNombre(t.paciente?.nombre_completo || ""),
              modulo: t.modulo?.nombre || "Admisiones",
            })),
            en_consulta: enConsulta.map((t) => ({
              codigo_turno: t.codigo_turno,
              nombre_paciente: mascararNombre(t.paciente?.nombre_completo || ""),
              consultorio: t.consultorio?.nombre || "Consultorio",
            })),
          },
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
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;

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

        // Emitir evento para desconectar TV antes de eliminar
        const io = (fastify as any).io;
        io.to(`tv:${sesion.sede_id}`).emit("tv:desconectar", {
          tipo: "tv:desconectar",
          timestamp: new Date(),
        });

        await prisma.sesionTV.delete({
          where: { id: sesion.id },
        });

        return reply.code(200).send({
          success: true,
          message: "Sesión de TV eliminada",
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
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;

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
          token: s.token,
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

