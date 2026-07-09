// backend/src/routes/admisiones.ts
// Rutas para dashboard de admisiones

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { TurnoService } from "../services/turnoService";
import { AuditLogService } from "../services/auditLogService";
import { prisma } from "../lib/prisma";
import { KPIDia } from "../types";
import { requireSedeAccess, sedeAutorizada, rechazarSedeAjena } from "../middleware";

export async function admisionesRouter(fastify: FastifyInstance) {
  /**
   * GET /api/admisiones/:sedeId/cola
   * Obtener cola de admisiones
   */
  fastify.get<{ Params: { sedeId: string }; Querystring: { modulo_id?: string } }>(
    "/:sedeId/cola",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const moduloId = request.query.modulo_id;
        const cola = await TurnoService.obtenerColaAdmisiones(
          request.params.sedeId,
          moduloId
        );

        return reply.code(200).send({
          success: true,
          data: cola,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/admisiones/:sedeId/modulos
   * Obtener estado de todos los módulos
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId/modulos",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const modulos = await prisma.moduloAdmision.findMany({
          where: { sede_id: request.params.sedeId },
          include: {
            usuario: {
              select: { id: true, nombre: true },
            },
            turnoActual: {
              select: {
                codigo_turno: true,
                paciente: { select: { nombre_completo: true } },
                tiempo_inicio_atencion: true,
              },
            },
          },
          orderBy: { numero: "asc" },
        });

        const modulosDTO = modulos.map((m) => ({
          id: m.id,
          numero: m.numero,
          nombre: m.nombre,
          estado: m.estado,
          usuario: m.usuario,
          turno_actual: m.turnoActual
            ? {
                codigo_turno: m.turnoActual.codigo_turno,
                paciente_nombre: m.turnoActual.paciente.nombre_completo,
                duracion_minutos: m.turnoActual.tiempo_inicio_atencion
                  ? Math.floor(
                      (Date.now() -
                        m.turnoActual.tiempo_inicio_atencion.getTime()) /
                        60000
                    )
                  : 0,
              }
            : null,
        }));

        return reply.code(200).send({
          success: true,
          data: modulosDTO,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * PATCH /api/admisiones/:sedeId/modulos/:moduloId/estado
   * Pausar/activar módulo
   */
  fastify.patch<{ Params: { sedeId: string; moduloId: string }; Body: any }>(
    "/:sedeId/modulos/:moduloId/estado",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;
        const { nuevo_estado } = request.body as any;

        if (!["ACTIVO", "PAUSADO", "CERRADO"].includes(nuevo_estado)) {
          throw new Error("Estado inválido");
        }

        const modulo = await prisma.moduloAdmision.update({
          where: { id: request.params.moduloId },
          data: {
            estado: nuevo_estado,
            pausado_desde:
              nuevo_estado === "PAUSADO" ? new Date() : null,
          },
        });

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: request.params.sedeId,
          accion: "MODULO_ESTADO_CAMBIO",
          entidad: "modulo",
          entidad_id: modulo.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "PATCH",
          endpoint_api: "/api/admisiones/:sedeId/modulos/:moduloId/estado",
          status_respuesta: 200,
          datos_despues: { estado: nuevo_estado },
        });

        // Emitir evento
        const io = (fastify as any).io;
        io.to(`sede:${request.params.sedeId}`).emit("modulo:estado", {
          tipo: "modulo:estado",
          sedeId: request.params.sedeId,
          data: { modulo_id: modulo.id, estado: nuevo_estado },
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: modulo,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/admisiones/:sedeId/kpi
   * Obtener KPIs del día
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId/kpi",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const hoy = new Date();
        hoy.setHours(0, 0, 0, 0);
        const manana = new Date(hoy);
        manana.setDate(manana.getDate() + 1);

        // Obtener todos los turnos del día
        const turnos = await prisma.turno.findMany({
          where: {
            sede_id: request.params.sedeId,
            creado_en: {
              gte: hoy,
              lt: manana,
            },
          },
          select: {
            estado: true,
            creado_en: true,
            actualizado_en: true,
            tiempo_inicio_atencion: true,
            tiempo_fin_atencion: true,
            es_prioritario: true,
          },
        });

        // Calcular KPIs
        const totalTurnos = turnos.length;
        const completados = turnos.filter((t) => t.estado === "COMPLETADO").length;
        const enEspera = turnos.filter((t) => t.estado === "EN_ESPERA").length;
        const noShows = turnos.filter((t) => t.estado === "NO_SHOW").length;
        const devueltos = turnos.filter((t) => t.estado === "DEVUELTO_ADMISIONES").length;

        // Tiempo promedio
        let tiempoPromedio = 0;
        const conTiempo = turnos.filter(
          (t) => t.tiempo_inicio_atencion && t.tiempo_fin_atencion
        );
        if (conTiempo.length > 0) {
          const tiempoTotal = conTiempo.reduce((sum, t) => {
            const inicio = t.tiempo_inicio_atencion!.getTime();
            const fin = t.tiempo_fin_atencion!.getTime();
            return sum + (fin - inicio) / 60000;
          }, 0);
          tiempoPromedio = Math.ceil(tiempoTotal / conTiempo.length);
        }

        // Tiempo promedio por etapa
        // Un turno REGISTRADO/DERIVADO no tiene tiempo_fin_atencion (ese campo solo
        // se llena al COMPLETAR la consulta). Para el tiempo de admisión usamos
        // actualizado_en (momento en que se registró/derivó) como fin de la etapa.
        const admisionesCompletos = turnos.filter(
          (t) =>
            (t.estado === "REGISTRADO" || t.estado === "DERIVADO_CONSULTORIO") &&
            t.tiempo_inicio_atencion
        );
        let tiempoPromedioAdmisiones = 0;
        if (admisionesCompletos.length > 0) {
          const tiempoTotal = admisionesCompletos.reduce((sum, t) => {
            const inicio = t.tiempo_inicio_atencion!.getTime();
            const fin = (t.tiempo_fin_atencion ?? t.actualizado_en).getTime();
            return sum + (fin - inicio) / 60000;
          }, 0);
          tiempoPromedioAdmisiones = Math.ceil(
            tiempoTotal / admisionesCompletos.length
          );
        }

        // Pacientes en espera larga (>20 min) — usar creado_en, no tiempo_inicio_atencion
        const enEsperaLarga = turnos.filter(
          (t: any) =>
            t.estado === "EN_ESPERA" &&
            t.creado_en &&
            (Date.now() - new Date(t.creado_en).getTime() > 20 * 60 * 1000)
        ).length;

        const kpi: KPIDia = {
          totalTurnos,
          completados,
          enEspera,
          noShows,
          devueltos,
          tiempoPromedioMinutos: tiempoPromedio,
          tiempoPromedioAdmisiones: tiempoPromedioAdmisiones,
          tiempoPromedioConsultorio: 0, // Lo calcula consultorio
          pacientesEnEsperaLarga: enEsperaLarga,
        };

        return reply.code(200).send({
          success: true,
          data: kpi,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/admisiones/:sedeId/cola-citas
   * Pacientes con cita programada esperando registro por admisiones
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId/cola-citas",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const hoy = new Date();
        hoy.setHours(0, 0, 0, 0);
        const manana = new Date(hoy);
        manana.setDate(manana.getDate() + 1);

        const turnos = await prisma.turno.findMany({
          where: {
            sede_id: request.params.sedeId,
            tipo_cola: "CONSULTORIO_DIRECTO",
            tiene_cita: true,
            estado: {
              in: ["EN_ESPERA", "DERIVADO_CONSULTORIO"],
            },
            creado_en: {
              gte: hoy,
              lt: manana,
            },
          },
          include: {
            paciente: true,
            consultorio: {
              select: { nombre: true, especialidad: true },
            },
          },
          orderBy: [{ es_prioritario: "desc" }, { creado_en: "asc" }],
        });

        return reply.code(200).send({
          success: true,
          data: turnos.map((t) => ({
            id: t.id,
            codigo_turno: t.codigo_turno,
            paciente: {
              nombre_completo: t.paciente.nombre_completo,
              tipo_documento: t.paciente.tipo_documento,
              numero_documento: t.paciente.numero_documento,
              fecha_nacimiento: t.paciente.fecha_nacimiento,
            },
            tipo_servicio: t.tipo_servicio,
            tiene_cita: t.tiene_cita,
            numero_cita: t.numero_cita,
            es_prioritario: t.es_prioritario,
            tipo_prioridad: t.tipo_prioridad,
            estado: t.estado,
            consultorio: t.consultorio,
            observaciones: t.observaciones,
            tiempo_espera_minutos: Math.floor(
              (Date.now() - t.creado_en.getTime()) / 60000
            ),
            creado_en: t.creado_en,
          })),
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/admisiones/turnos/:turnoId/confirmar-cita
   * Confirmar cita y asignar a consultorio específico
   */
  fastify.post<{ Params: { turnoId: string }; Body: { consultorio_id: string } }>(
    "/turnos/:turnoId/confirmar-cita",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;
        const { consultorio_id } = request.body as any;

        if (!consultorio_id) {
          return reply.code(400).send({
            success: false,
            error: { message: "Se requiere consultorio_id" },
          });
        }

        // Validar que el consultorio tiene médico asignado
        const consultorioTarget = await prisma.consultorio.findUnique({ where: { id: consultorio_id } });
        if (!consultorioTarget?.usuario_id) {
          return reply.code(400).send({
            success: false,
            error: { message: "El consultorio seleccionado no tiene médico asignado. Asigne un médico antes de confirmar la cita." },
            timestamp: new Date(),
          });
        }

        const turno = await prisma.turno.findUnique({
          where: { id: request.params.turnoId },
          include: { paciente: true },
        });

        if (!turno) {
          return reply.code(404).send({
            success: false,
            error: { message: "Turno no encontrado" },
          });
        }

        if (!sedeAutorizada(request, turno.sede_id)) {
          return rechazarSedeAjena(reply);
        }

        // El consultorio debe pertenecer a la misma sede del turno
        if (consultorioTarget.sede_id !== turno.sede_id) {
          return reply.code(400).send({
            success: false,
            error: { message: "El consultorio pertenece a otra sede" },
            timestamp: new Date(),
          });
        }

        if (turno.estado !== "EN_ESPERA") {
          return reply.code(400).send({
            success: false,
            error: { message: `No se puede confirmar un turno en estado ${turno.estado}` },
          });
        }

        const turnoActualizado = await TurnoService.derivar(
          turno.id,
          { consultorio_id, observacion: "Cita confirmada por admisiones" },
          usuarioId
        );

        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: turno.sede_id,
          accion: "CITA_CONFIRMADA",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/admisiones/turnos/:turnoId/confirmar-cita",
          status_respuesta: 200,
          datos_despues: { consultorio_id },
        });

        const io = (fastify as any).io;
        io.to(`sede:${turno.sede_id}`).emit("turno:estado_cambio", {
          tipo: "turno:estado_cambio",
          sedeId: turno.sede_id,
          data: turnoActualizado,
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: turnoActualizado,
          message: "Cita confirmada y paciente derivado al consultorio",
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/admisiones/turnos/:turnoId/enviar-admisiones
   * La cita del paciente no aparece registrada en el sistema de la clínica:
   * el turno pasa a la cola de admisiones (mismo código) para que sea llamado
   * en ventanilla y allí le resuelvan/agenden la cita.
   */
  fastify.post<{ Params: { turnoId: string } }>(
    "/turnos/:turnoId/enviar-admisiones",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      try {
        const usuarioId = request.user.sub;

        const turno = await prisma.turno.findUnique({
          where: { id: request.params.turnoId },
        });

        if (!turno) {
          return reply.code(404).send({
            success: false,
            error: { message: "Turno no encontrado" },
            timestamp: new Date(),
          });
        }

        if (!sedeAutorizada(request, turno.sede_id)) {
          return rechazarSedeAjena(reply);
        }

        if (turno.tipo_cola !== "CONSULTORIO_DIRECTO") {
          return reply.code(400).send({
            success: false,
            error: { message: "Este turno ya está en la cola de admisiones" },
            timestamp: new Date(),
          });
        }

        if (turno.estado !== "EN_ESPERA") {
          return reply.code(400).send({
            success: false,
            error: { message: `Solo se pueden enviar a admisiones citas pendientes de confirmar (estado actual: ${turno.estado})` },
            timestamp: new Date(),
          });
        }

        const [turnoActualizado] = await prisma.$transaction([
          prisma.turno.update({
            where: { id: turno.id },
            data: {
              tipo_cola: "ADMISIONES",
              observaciones: "Cita no registrada — enviado a admisiones para verificar/agendar",
            },
            include: { paciente: true },
          }),
          prisma.eventoTurno.create({
            data: {
              turno_id: turno.id,
              estado_anterior: turno.estado,
              estado_nuevo: turno.estado, // sigue EN_ESPERA; lo que cambia es la cola
              tipo_evento: "TURNO_REASIGNADO",
              fuente: "ADMISIONES",
              usuario_id: usuarioId,
              observacion: "Cita no registrada: turno enviado a cola de admisiones",
              ip_origen: request.ip,
              user_agent: request.headers["user-agent"],
            },
          }),
        ]);

        await AuditLogService.log({
          usuario_id: usuarioId,
          sede_id: turno.sede_id,
          accion: "CITA_ENVIADA_ADMISIONES",
          entidad: "turno",
          entidad_id: turno.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/admisiones/turnos/:turnoId/enviar-admisiones",
          status_respuesta: 200,
          datos_despues: { tipo_cola: "ADMISIONES" },
        });

        const io = (fastify as any).io;
        io.to(`sede:${turno.sede_id}`).emit("turno:estado_cambio", {
          tipo: "turno:estado_cambio",
          sedeId: turno.sede_id,
          data: turnoActualizado,
          timestamp: new Date(),
          source: "backend",
        });

        return reply.code(200).send({
          success: true,
          data: turnoActualizado,
          message: "Turno enviado a la cola de admisiones",
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/admisiones/:sedeId/historial-reciente
   * Últimas acciones realizadas
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId/historial-reciente",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      try {
        const hace1hora = new Date(Date.now() - 60 * 60 * 1000);

        const eventos = await prisma.eventoTurno.findMany({
          where: {
            turno: {
              sede_id: request.params.sedeId,
            },
            timestamp: {
              gte: hace1hora,
            },
          },
          include: {
            turno: {
              select: {
                codigo_turno: true,
                paciente: { select: { nombre_completo: true } },
              },
            },
            usuario: {
              select: { nombre: true },
            },
          },
          orderBy: {
            timestamp: "desc",
          },
          take: 20,
        });

        const historial = eventos.map((e) => ({
          timestamp: e.timestamp,
          turno_codigo: e.turno.codigo_turno,
          paciente: e.turno.paciente.nombre_completo,
          accion: e.tipo_evento,
          usuario: e.usuario?.nombre || "Sistema",
        }));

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
}

