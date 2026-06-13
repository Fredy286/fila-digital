// backend/src/routes/admisiones.ts
// Rutas para dashboard de admisiones

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { TurnoService } from "../services/turnoService";
import { AuditLogService } from "../services/auditLogService";
import { prisma } from "../lib/prisma";
import { KPIDia } from "../types";

export async function admisionesRouter(fastify: FastifyInstance) {
  /**
   * GET /api/admisiones/:sedeId/cola
   * Obtener cola de admisiones
   */
  fastify.get<{ Params: { sedeId: string }; Querystring: { modulo_id?: string } }>(
    "/:sedeId/cola",
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const context = (request as any).context;

        // Verificar acceso a la sede
        if (context?.sedeId && context.sedeId !== request.params.sedeId) {
          if (context?.rol !== "SUPERADMIN") {
            throw new Error("No tiene acceso a esta sede");
          }
        }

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
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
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
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const usuarioId = request.user.sub;
        const { nuevo_estado } = request.body;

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
        io.to(`modulo:${modulo.numero}`).emit("modulo:estado", {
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
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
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
        const admisionesCompletos = turnos.filter(
          (t) =>
            t.estado === "REGISTRADO" &&
            t.tiempo_inicio_atencion &&
            t.tiempo_fin_atencion
        );
        let tiempoPromedioAdmisiones = 0;
        if (admisionesCompletos.length > 0) {
          const tiempoTotal = admisionesCompletos.reduce((sum, t) => {
            const inicio = t.tiempo_inicio_atencion!.getTime();
            const fin = t.tiempo_fin_atencion!.getTime();
            return sum + (fin - inicio) / 60000;
          }, 0);
          tiempoPromedioAdmisiones = Math.ceil(
            tiempoTotal / admisionesCompletos.length
          );
        }

        // Pacientes en espera larga (>20 min)
        const enEsperaLarga = turnos.filter(
          (t) =>
            t.estado === "EN_ESPERA" &&
            (Date.now() - t.tiempo_inicio_atencion?.getTime()! > 20 * 60 * 1000)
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
   * GET /api/admisiones/:sedeId/historial-reciente
   * Últimas acciones realizadas
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId/historial-reciente",
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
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
