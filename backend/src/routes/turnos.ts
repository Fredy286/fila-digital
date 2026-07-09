// backend/src/routes/turnos.ts
// Rutas de turnos

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { TurnoService } from "../services/turnoService";
import {
  crearTurnoSchema,
  cambiarEstadoTurnoSchema,
  derivarTurnoSchema,
  reasignarTurnoSchema,
  devolverTurnoSchema,
  filtrosTurnoSchema,
} from "../schemas/validation";
import { AuditLogService } from "../services/auditLogService";
import { prisma } from "../lib/prisma";
import { sedeAutorizada, rechazarSedeAjena } from "../middleware";

export async function turnosRouter(fastify: FastifyInstance) {
  /**
   * Verifica que el turno existe y pertenece a la sede del usuario.
   * Devuelve la sede del turno, o null si ya se respondió 404/403.
   */
  async function verificarTurnoDeSede(
    request: FastifyRequest,
    reply: FastifyReply,
    turnoId: string
  ): Promise<{ sede_id: string } | null> {
    const turno = await prisma.turno.findUnique({
      where: { id: turnoId },
      select: { sede_id: true },
    });
    if (!turno) {
      reply.code(404).send({
        success: false,
        error: { message: "Turno no encontrado" },
        timestamp: new Date(),
      });
      return null;
    }
    if (!sedeAutorizada(request, turno.sede_id)) {
      rechazarSedeAjena(reply);
      return null;
    }
    return turno;
  }
  /**
   * POST /api/turnos
   * Crear nuevo turno (desde formulario de paciente)
   * NO requiere autenticación
   */
  fastify.post<{ Body: any; Querystring: { sede_id?: string } }>(
    "/",
    async (request, reply) => {
      try {
        const body = request.body as any;
        const sedeId = request.query.sede_id || body?.sede_id;

        if (!sedeId) {
          throw new Error("sede_id requerido");
        }

        // Validar datos
        const datos = crearTurnoSchema.parse(request.body);

        // Crear turno
        const turno = await TurnoService.crear(sedeId, datos);

        // Auditar
        await AuditLogService.log({
          sede_id: sedeId,
          accion: "TURNO_CREADO",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/turnos",
          status_respuesta: 201,
          datos_despues: {
            codigo_turno: turno.codigo_turno,
            tipo_cola: turno.tipo_cola,
            paciente: turno.paciente.nombre_completo,
          },
        });

        // Emitir evento WebSocket
        const io = (fastify as any).io;
        io.to(`sede:${sedeId}`).emit("turno:nuevo", {
          tipo: "turno:nuevo",
          sedeId,
          data: turno,
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(201).send({
          success: true,
          data: turno,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/turnos/:id
   * Obtener turno por ID
   */
  fastify.get<{ Params: { id: string } }>(
    "/:id",
    async (request, reply) => {
      try {
        const turno = await TurnoService.obtenerPorId(request.params.id);

        return reply.code(200).send({
          success: true,
          data: turno,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/turnos/codigo/:codigo
   * Obtener turno por código (para paciente)
   */
  fastify.get<{ Params: { codigo: string }; Querystring: { sede_id: string } }>(
    "/codigo/:codigo",
    async (request, reply) => {
      try {
        const sedeId = request.query.sede_id;
        const codigo = request.params.codigo;

        if (!sedeId) {
          throw new Error("sede_id requerido");
        }

        const turno = await TurnoService.obtenerPorCodigo(sedeId, codigo);

        return reply.code(200).send({
          success: true,
          data: turno,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * PATCH /api/turnos/:id/estado
   * Cambiar estado del turno
   * Requiere autenticación
   */
  fastify.patch<{ Params: { id: string }; Body: any }>(
    "/:id/estado",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;
        const context = (request as any).requestCtx;

        if (!(await verificarTurnoDeSede(request, reply, request.params.id))) return;

        // Validar datos
        const datos = cambiarEstadoTurnoSchema.parse(request.body);

        // ── Verificación de capacidad de módulos (sede-level) ───────────────
        // Aplica tanto a LLAMADO como a EN_ADMISIONES ("Llegó").
        // Regla: turnos activos (LLAMADO + EN_ADMISIONES) < módulos activos.
        if (["LLAMADO", "EN_ADMISIONES"].includes(datos.nuevo_estado)) {
          const turnoActual = await prisma.turno.findUnique({
            where: { id: request.params.id },
            select: { tipo_cola: true, sede_id: true },
          });

          if (turnoActual?.tipo_cola === "ADMISIONES") {
            const sedeIdCheck = turnoActual.sede_id || context?.sedeId;

            const [modulosActivos, turnosActivos] = await Promise.all([
              prisma.moduloAdmision.count({
                where: { sede_id: sedeIdCheck, estado: "ACTIVO" },
              }),
              prisma.turno.count({
                where: {
                  sede_id: sedeIdCheck,
                  tipo_cola: "ADMISIONES",
                  estado: { in: ["LLAMADO", "EN_ADMISIONES"] },
                  id: { not: request.params.id }, // excluir el turno actual
                },
              }),
            ]);

            if (modulosActivos > 0 && turnosActivos >= modulosActivos) {
              return reply.code(409).send({
                success: false,
                error: {
                  code: "CAPACIDAD_MAXIMA",
                  message: `Todos los módulos están ocupados (${modulosActivos} módulo${modulosActivos !== 1 ? "s" : ""} activo${modulosActivos !== 1 ? "s" : ""}). Finalice la atención actual antes de llamar a otro paciente.`,
                },
                timestamp: new Date(),
              });
            }

            // Para LLAMADO: intentar asignar el módulo del usuario si lo tiene
            if (datos.nuevo_estado === "LLAMADO") {
              const miModulo = await prisma.moduloAdmision.findFirst({
                where: { usuario_id: usuarioId, sede_id: sedeIdCheck },
              });
              if (miModulo) {
                (datos as any).modulo_id = miModulo.id;
              }
            }
          }
        }

        // Cambiar estado
        const turno = await TurnoService.cambiarEstado(
          request.params.id,
          datos,
          usuarioId,
          context?.sedeId
        );

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: turno.sede_id,
          accion: "TURNO_ESTADO_CAMBIO",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "PATCH",
          endpoint_api: "/api/turnos/:id/estado",
          status_respuesta: 200,
          datos_despues: {
            nuevo_estado: datos.nuevo_estado,
          },
        });

        // Emitir evento WebSocket
        const io = (fastify as any).io;
        io.to(`sede:${turno.sede_id}`).emit("turno:estado_cambio", {
          tipo: "turno:estado_cambio",
          sedeId: turno.sede_id,
          data: turno,
          timestamp: new Date(),
          source: "backend",
        });

        // Emitir eventos a TV según estado
        if (datos.nuevo_estado === "LLAMADO") {
          const modulo = turno.modulo_id
            ? await prisma.moduloAdmision.findUnique({ where: { id: turno.modulo_id } })
            : null;
          const destino = modulo
            ? `MÓDULO ${modulo.numero}`
            : turno.tipo_cola === "ADMISIONES" ? "ADMISIONES" : "CONSULTORIO";
          io.to(`tv:${turno.sede_id}`).emit("tv:llamado", {
            tipo: "tv:llamado",
            sedeId: turno.sede_id,
            data: {
              codigo_turno: turno.codigo_turno,
              destino,
              nombre_paciente: turno.paciente.nombre_completo.split(" ")[0],
              timestamp: new Date(),
            },
            timestamp: new Date(),
            source: "backend",
          });
        }

        if (datos.nuevo_estado === "EN_ADMISIONES") {
          io.to(`tv:${turno.sede_id}`).emit("tv:en_atencion", {
            tipo: "tv:en_atencion",
            sedeId: turno.sede_id,
            data: { codigo_turno: turno.codigo_turno, destino: "ADMISIONES", timestamp: new Date() },
            timestamp: new Date(),
            source: "backend",
          });
        }

        if (["REGISTRADO", "DERIVADO_CONSULTORIO", "NO_SHOW"].includes(datos.nuevo_estado)) {
          io.to(`tv:${turno.sede_id}`).emit("tv:libre", {
            tipo: "tv:libre",
            sedeId: turno.sede_id,
            data: { codigo_turno: turno.codigo_turno, timestamp: new Date() },
            timestamp: new Date(),
            source: "backend",
          });
        }

        return reply.code(200).send({
          success: true,
          data: turno,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/turnos/:id/derivar
   * Derivar turno a un consultorio
   */
  fastify.post<{ Params: { id: string }; Body: any }>(
    "/:id/derivar",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;
        const context = (request as any).requestCtx;

        const turnoSede = await verificarTurnoDeSede(request, reply, request.params.id);
        if (!turnoSede) return;

        // Validar datos
        const datos = derivarTurnoSchema.parse(request.body);

        // Validar que el consultorio tiene médico asignado
        const consultorioTarget = await prisma.consultorio.findUnique({ where: { id: datos.consultorio_id } });
        if (!consultorioTarget?.usuario_id) {
          return reply.code(400).send({
            success: false,
            error: { message: "El consultorio seleccionado no tiene médico asignado. Asigne un médico antes de derivar pacientes." },
            timestamp: new Date(),
          });
        }

        // El consultorio destino debe ser de la misma sede del turno
        if (consultorioTarget.sede_id !== turnoSede.sede_id) {
          return reply.code(400).send({
            success: false,
            error: { message: "El consultorio pertenece a otra sede" },
            timestamp: new Date(),
          });
        }

        // Derivar
        const turno = await TurnoService.derivar(
          request.params.id,
          datos,
          usuarioId
        );

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: turno.sede_id,
          accion: "TURNO_DERIVADO",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/turnos/:id/derivar",
          status_respuesta: 200,
          datos_despues: {
            consultorio_id: datos.consultorio_id,
          },
        });

        // Emitir evento
        const io = (fastify as any).io;
        io.to(`sede:${turno.sede_id}`).emit("turno:estado_cambio", {
          tipo: "turno:estado_cambio",
          sedeId: turno.sede_id,
          data: turno,
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: turno,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/turnos/:id/reasignar
   * Reasignar turno a otro módulo
   */
  fastify.post<{ Params: { id: string }; Body: any }>(
    "/:id/reasignar",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;

        if (!(await verificarTurnoDeSede(request, reply, request.params.id))) return;

        // Validar datos
        const datos = reasignarTurnoSchema.parse(request.body);

        // Reasignar
        const turno = await TurnoService.reasignar(
          request.params.id,
          datos,
          usuarioId
        );

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: turno.sede_id,
          accion: "TURNO_REASIGNADO",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/turnos/:id/reasignar",
          status_respuesta: 200,
        });

        // Emitir evento
        const io = (fastify as any).io;
        io.to(`sede:${turno.sede_id}`).emit("cola:actualizada", {
          tipo: "cola:actualizada",
          sedeId: turno.sede_id,
          data: { turno_id: turno.id, modulo_id: datos.modulo_id },
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: turno,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/turnos/:id/devolver
   * Devolver turno desde consultorio a admisiones
   */
  fastify.post<{ Params: { id: string }; Body: any }>(
    "/:id/devolver",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;

        if (!(await verificarTurnoDeSede(request, reply, request.params.id))) return;

        // Validar datos
        const datos = devolverTurnoSchema.parse(request.body);

        // Devolver
        const turno = await TurnoService.devolver(
          request.params.id,
          datos,
          usuarioId
        );

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: turno.sede_id,
          accion: "TURNO_DEVUELTO",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/turnos/:id/devolver",
          status_respuesta: 200,
        });

        // Emitir evento
        const io = (fastify as any).io;
        io.to(`sede:${turno.sede_id}`).emit("turno:estado_cambio", {
          tipo: "turno:estado_cambio",
          sedeId: turno.sede_id,
          data: turno,
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: turno,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * DELETE /api/turnos/:id
   * Cancelar turno
   */
  fastify.delete<{ Params: { id: string } }>(
    "/:id",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;

        if (!(await verificarTurnoDeSede(request, reply, request.params.id))) return;

        // Cancelar
        const turno = await TurnoService.cancelar(request.params.id, usuarioId);

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: turno.sede_id,
          accion: "TURNO_CANCELADO",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "DELETE",
          endpoint_api: "/api/turnos/:id",
          status_respuesta: 200,
        });

        // Emitir evento
        const io = (fastify as any).io;
        io.to(`sede:${turno.sede_id}`).emit("turno:estado_cambio", {
          tipo: "turno:estado_cambio",
          sedeId: turno.sede_id,
          data: turno,
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: turno,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/turnos/:id/re-llamar
   * Volver a emitir el llamado en TV sin cambiar estado
   */
  fastify.post<{ Params: { id: string } }>(
    "/:id/re-llamar",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const turno = await prisma.turno.findUnique({
          where: { id: request.params.id },
          include: { paciente: true, modulo: true, consultorio: true },
        });
        if (!turno) {
          return reply.code(404).send({ success: false, error: { message: "Turno no encontrado" }, timestamp: new Date() });
        }
        if (!sedeAutorizada(request, turno.sede_id)) {
          return rechazarSedeAjena(reply);
        }
        if (turno.estado !== "LLAMADO" && turno.estado !== "LLAMADO_CONSULTORIO") {
          return reply.code(400).send({ success: false, error: { message: "El turno no está en estado llamado" }, timestamp: new Date() });
        }

        const io = (fastify as any).io;
        // El destino depende del estado actual: si va a consultorio, mostrar el
        // consultorio; si está en admisiones, mostrar el módulo.
        const esConsultorio = ["LLAMADO_CONSULTORIO", "LLEGO_CONSULTORIO", "EN_CONSULTA", "DERIVADO_CONSULTORIO"].includes(turno.estado);
        const modulo = turno.modulo_id
          ? await prisma.moduloAdmision.findUnique({ where: { id: turno.modulo_id } })
          : null;
        const destino = esConsultorio
          ? (turno.consultorio?.nombre || "CONSULTORIO")
          : modulo ? `MÓDULO ${modulo.numero}` : "ADMISIONES";

        io.to(`tv:${turno.sede_id}`).emit("tv:llamado", {
          tipo: "tv:llamado",
          sedeId: turno.sede_id,
          data: {
            codigo_turno: turno.codigo_turno,
            destino,
            nombre_paciente: turno.paciente.nombre_completo.split(" ")[0],
            timestamp: new Date(),
          },
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({ success: true, timestamp: new Date() });
      } catch (error) {
        throw error;
      }
    }
  );
}

