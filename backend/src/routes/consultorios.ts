// backend/src/routes/consultorios.ts
// Rutas para dashboard de consultorios

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { TurnoService } from "../services/turnoService";
import { AuditLogService } from "../services/auditLogService";
import { prisma } from "../lib/prisma";
import { requireSedeAccess, sedeAutorizada, rechazarSedeAjena } from "../middleware";

export async function consultoriosRouter(fastify: FastifyInstance) {
  /**
   * GET /api/consultorios/:sedeId/pendientes
   * Obtener pacientes pendientes de consultorio actual
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId/pendientes",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const context = (request as any).requestCtx;

        // Obtener consultorio del usuario
        const usuario = await prisma.usuario.findUnique({
          where: { id: context.usuarioId },
          include: {
            consultoriosAsignados: {
              where: { sede_id: request.params.sedeId },
            },
          },
        });

        if (!usuario?.consultoriosAsignados.length) {
          // Permitir acceso sin consultorio — el panel mostrará un mensaje informativo
          return reply.code(200).send({
            success: true,
            data: null,
            timestamp: new Date(),
          });
        }

        const consultorioId = usuario.consultoriosAsignados[0].id;

        // Obtener turnos pendientes (cola) y el turno en atención actual (EN_CONSULTA)
        const [turnos, turnosEnConsulta] = await Promise.all([
          prisma.turno.findMany({
            where: {
              consultorio_id: consultorioId,
              estado: {
                in: [
                  "DERIVADO_CONSULTORIO",
                  "LLAMADO_CONSULTORIO",
                  "LLEGO_CONSULTORIO",
                ],
              },
            },
            include: { paciente: true },
            orderBy: [{ es_prioritario: "desc" }, { creado_en: "asc" }],
          }),
          prisma.turno.findFirst({
            where: { consultorio_id: consultorioId, estado: "EN_CONSULTA" },
            include: { paciente: true },
            orderBy: { tiempo_inicio_atencion: "desc" },
          }),
        ]);

        const mapearTurno = (t: any) => ({
          id: t.id,
          codigo_turno: t.codigo_turno,
          paciente_nombre: t.paciente.nombre_completo,
          paciente_documento: `${t.paciente.tipo_documento} ${t.paciente.numero_documento}`,
          paciente_fecha_nacimiento: t.paciente.fecha_nacimiento,
          tipo_servicio: t.tipo_servicio,
          tiene_cita: t.tiene_cita,
          numero_cita: t.numero_cita,
          es_prioritario: t.es_prioritario,
          observaciones: t.observaciones,
          estado: t.estado,
          tiempo_espera_minutos: Math.floor((Date.now() - t.creado_en.getTime()) / 60000),
          tiempo_atencion_segundos: t.tiempo_inicio_atencion
            ? Math.floor((Date.now() - t.tiempo_inicio_atencion.getTime()) / 1000)
            : 0,
          creado_en: t.creado_en,
        });

        const pendientes = turnos.map(mapearTurno);
        const en_atencion = turnosEnConsulta ? mapearTurno(turnosEnConsulta) : null;

        return reply.code(200).send({
          success: true,
          data: {
            consultorio: {
              id: consultorioId,
              nombre: usuario.consultoriosAsignados[0].nombre,
              especialidad: usuario.consultoriosAsignados[0].especialidad,
            },
            pendientes,
            en_atencion,
            total: pendientes.length,
          },
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/consultorios/:consultorioId/llamar
   * Llamar al siguiente paciente
   */
  fastify.post<{ Params: { consultorioId: string } }>(
    "/:consultorioId/llamar",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;

        // El consultorio debe existir y pertenecer a la sede del usuario
        const consultorioSede = await prisma.consultorio.findUnique({
          where: { id: request.params.consultorioId },
          select: { sede_id: true },
        });
        if (!consultorioSede) {
          return reply.code(404).send({
            success: false,
            error: { message: "Consultorio no encontrado" },
            timestamp: new Date(),
          });
        }
        if (!sedeAutorizada(request, consultorioSede.sede_id)) {
          return rechazarSedeAjena(reply);
        }

        // Verificar capacidad: solo 1 paciente activo por consultorio
        const turnoActivo = await prisma.turno.findFirst({
          where: {
            consultorio_id: request.params.consultorioId,
            estado: { in: ["LLAMADO_CONSULTORIO", "EN_CONSULTA"] },
          },
        });
        if (turnoActivo) {
          const msg = turnoActivo.estado === "EN_CONSULTA"
            ? "Ya tiene una consulta en curso. Finalícela antes de llamar al siguiente paciente."
            : "Ya hay un paciente llamado. Confirme su llegada o márquelo como no presentado antes de llamar a otro.";
          return reply.code(409).send({
            success: false,
            error: { code: "CONSULTORIO_OCUPADO", message: msg },
            timestamp: new Date(),
          });
        }

        // Obtener el siguiente turno en DERIVADO_CONSULTORIO
        const turno = await prisma.turno.findFirst({
          where: {
            consultorio_id: request.params.consultorioId,
            estado: "DERIVADO_CONSULTORIO",
          },
          include: { paciente: true },
          orderBy: [{ es_prioritario: "desc" }, { creado_en: "asc" }],
        });

        if (!turno) {
          return reply.code(404).send({
            success: false,
            error: {
              code: "NO_TURNOS",
              message: "No hay pacientes pendientes",
            },
            timestamp: new Date(),
          });
        }

        // Cambiar estado a LLAMADO_CONSULTORIO
        const turnoActualizado = await TurnoService.cambiarEstado(
          turno.id,
          { nuevo_estado: "LLAMADO_CONSULTORIO" },
          usuarioId,
          turno.sede_id
        );

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: turno.sede_id,
          accion: "CONSULTORIO_LLAMADO",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/consultorios/:consultorioId/llamar",
          status_respuesta: 200,
        });

        // Emitir evento WebSocket
        const io = (fastify as any).io;
        io.to(`sede:${turno.sede_id}`).emit("turno:llamado", {
          tipo: "turno:llamado",
          sedeId: turno.sede_id,
          data: turnoActualizado,
          timestamp: new Date(),
          source: "backend",
        });

        // Emitir a TV
        const consultorio = await prisma.consultorio.findUnique({
          where: { id: request.params.consultorioId },
        });

        io.to(`tv:${turno.sede_id}`).emit("tv:llamado", {
          tipo: "tv:llamado",
          sedeId: turno.sede_id,
          data: {
            codigo_turno: turno.codigo_turno,
            destino: consultorio?.nombre || "CONSULTORIO",
            nombre_paciente: turno.paciente.nombre_completo.split(" ")[0],
            timestamp: new Date(),
          },
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: turnoActualizado,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/consultorios/:consultorioId/iniciar/:turnoId
   * Marcar turno como iniciado (EN_CONSULTA)
   */
  fastify.post<{ Params: { consultorioId: string; turnoId: string } }>(
    "/:consultorioId/iniciar/:turnoId",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;

        const turno = await prisma.turno.findUnique({
          where: { id: request.params.turnoId },
          include: { paciente: true },
        });

        if (!turno) {
          throw new Error("Turno no encontrado");
        }

        if (!sedeAutorizada(request, turno.sede_id)) {
          return rechazarSedeAjena(reply);
        }

        // El turno debe pertenecer a este consultorio
        if (turno.consultorio_id !== request.params.consultorioId) {
          return reply.code(400).send({
            success: false,
            error: { code: "TURNO_NO_PERTENECE", message: "El turno no pertenece a este consultorio." },
            timestamp: new Date(),
          });
        }

        // Capacidad: solo 1 consulta en curso por consultorio
        const enConsulta = await prisma.turno.findFirst({
          where: {
            consultorio_id: request.params.consultorioId,
            estado: "EN_CONSULTA",
            id: { not: request.params.turnoId },
          },
        });
        if (enConsulta) {
          return reply.code(409).send({
            success: false,
            error: { code: "CONSULTORIO_OCUPADO", message: "Ya tiene una consulta en curso. Finalícela antes de iniciar otra." },
            timestamp: new Date(),
          });
        }

        const turnoActualizado = await TurnoService.cambiarEstado(
          turno.id,
          { nuevo_estado: "EN_CONSULTA" },
          usuarioId,
          turno.sede_id
        );

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: turno.sede_id,
          accion: "CONSULTORIO_INICIAR_ATENCION",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/consultorios/:consultorioId/iniciar/:turnoId",
          status_respuesta: 200,
        });

        // Emitir evento
        const io = (fastify as any).io;
        io.to(`sede:${turno.sede_id}`).emit("turno:estado_cambio", {
          tipo: "turno:estado_cambio",
          sedeId: turno.sede_id,
          data: turnoActualizado,
          timestamp: new Date(),
          source: "backend",
        });

        // Emitir a TV: consultorio ocupado
        const consultorioInfo = await prisma.consultorio.findUnique({ where: { id: request.params.consultorioId } });
        io.to(`tv:${turno.sede_id}`).emit("tv:en_atencion", {
          tipo: "tv:en_atencion",
          sedeId: turno.sede_id,
          data: { codigo_turno: turno.codigo_turno, destino: consultorioInfo?.nombre || "CONSULTORIO", timestamp: new Date() },
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: turnoActualizado,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/consultorios/:consultorioId/completar/:turnoId
   * Marcar turno como completado
   */
  fastify.post<{ Params: { consultorioId: string; turnoId: string } }>(
    "/:consultorioId/completar/:turnoId",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;

        const turno = await prisma.turno.findUnique({
          where: { id: request.params.turnoId },
          include: { paciente: true },
        });

        if (!turno) {
          throw new Error("Turno no encontrado");
        }

        if (!sedeAutorizada(request, turno.sede_id)) {
          return rechazarSedeAjena(reply);
        }

        // El turno debe pertenecer a este consultorio
        if (turno.consultorio_id !== request.params.consultorioId) {
          return reply.code(400).send({
            success: false,
            error: { code: "TURNO_NO_PERTENECE", message: "El turno no pertenece a este consultorio." },
            timestamp: new Date(),
          });
        }

        const turnoActualizado = await TurnoService.cambiarEstado(
          turno.id,
          { nuevo_estado: "COMPLETADO" },
          usuarioId,
          turno.sede_id
        );

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: turno.sede_id,
          accion: "CONSULTORIO_COMPLETADO",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/consultorios/:consultorioId/completar/:turnoId",
          status_respuesta: 200,
          datos_despues: {
            duracion_total: turnoActualizado.actualizado_en
              ? Math.floor(
                  (turnoActualizado.actualizado_en.getTime() -
                    turno.creado_en.getTime()) /
                    60000
                )
              : 0,
          },
        });

        // Emitir evento
        const io = (fastify as any).io;
        io.to(`sede:${turno.sede_id}`).emit("turno:estado_cambio", {
          tipo: "turno:estado_cambio",
          sedeId: turno.sede_id,
          data: turnoActualizado,
          timestamp: new Date(),
          source: "backend",
        });

        // Emitir a TV: turno completado
        io.to(`tv:${turno.sede_id}`).emit("tv:libre", {
          tipo: "tv:libre",
          sedeId: turno.sede_id,
          data: { codigo_turno: turno.codigo_turno, timestamp: new Date() },
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: turnoActualizado,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/consultorios/:sedeId/todos
   * Obtener todos los consultorios de la sede
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId/todos",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const consultorios = await prisma.consultorio.findMany({
          where: { sede_id: request.params.sedeId },
          include: {
            usuario: { select: { nombre: true } },
          },
          orderBy: { codigo: "asc" },
        });

        const consultoriosDTO = consultorios.map((c) => ({
          id: c.id,
          codigo: c.codigo,
          nombre: c.nombre,
          especialidad: c.especialidad,
          profesional: c.usuario?.nombre || c.profesional,
          usuario_id: c.usuario_id,
          estado: c.estado,
          acepta_directo: c.acepta_directo,
        }));

        return reply.code(200).send({
          success: true,
          data: consultoriosDTO,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );
}

