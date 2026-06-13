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

export async function turnosRouter(fastify: FastifyInstance) {
  /**
   * POST /api/turnos
   * Crear nuevo turno (desde formulario de paciente)
   * NO requiere autenticación
   */
  fastify.post<{ Body: any; Querystring: { sede_id: string } }>(
    "/",
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const sedeId = request.query.sede_id;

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
    async (request: FastifyRequest, reply: FastifyReply) => {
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
    async (request: FastifyRequest, reply: FastifyReply) => {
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
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const usuarioId = request.user.sub;
        const context = (request as any).context;

        // Validar datos
        const datos = cambiarEstadoTurnoSchema.parse(request.body);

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

        // Si fue llamado, emitir a TV
        if (datos.nuevo_estado === "LLAMADO") {
          io.to(`tv:${turno.sede_id}`).emit("tv:llamado", {
            tipo: "tv:llamado",
            sedeId: turno.sede_id,
            data: {
              codigo_turno: turno.codigo_turno,
              destino: turno.modulo_id
                ? `MÓDULO ${
                    (
                      await prisma.moduloAdmision.findUnique({
                        where: { id: turno.modulo_id },
                      })
                    )?.numero
                  }`
                : `CONSULTORIO`,
              nombre_paciente: turno.paciente.nombre_completo.split(" ")[0], // Solo primer nombre
              timestamp: new Date(),
            },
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
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const usuarioId = request.user.sub;
        const context = (request as any).context;

        // Validar datos
        const datos = derivarTurnoSchema.parse(request.body);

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
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const usuarioId = request.user.sub;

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
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const usuarioId = request.user.sub;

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
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const usuarioId = request.user.sub;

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
}
