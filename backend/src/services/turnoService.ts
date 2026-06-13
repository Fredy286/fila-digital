// backend/src/services/turnoService.ts
// Servicio de turnos — crear, actualizar, derivar, completar

import { prisma } from "../lib/prisma";
import {
  TurnoDTO,
  ColaTurnosResponse,
  NotFoundError,
  BusinessLogicError,
  ConflictError,
  DomainError,
} from "../types";
import {
  ClasificadorTurno,
  GeneradorCodigoTurno,
  EstimadorTiempoAtencion,
} from "./clasificadorTurno";
import {
  CrearTurnoInput,
  CambiarEstadoTurnoInput,
  DerivarTurnoInput,
  ReasignarTurnoInput,
  DevolverTurnoInput,
  validarTransicionEstado,
} from "../schemas/validation";
import { TipoEventoTurno, FuenteEventoTurno } from "@prisma/client";

// ============================================================================
// TURNO SERVICE
// ============================================================================

export class TurnoService {
  /**
   * Crear un nuevo turno desde el formulario del paciente
   * Implementa la lógica completa: clasificar, generar código, estimar tiempo
   */
  static async crear(
    sedeId: string,
    datos: CrearTurnoInput
  ): Promise<TurnoDTO> {
    // Paso 1: Validar que la sede existe
    const sede = await prisma.sede.findUnique({
      where: { id: sedeId },
    });

    if (!sede || !sede.activo) {
      throw new NotFoundError("Sede", sedeId);
    }

    // Paso 2: Clasificar turno (aplica todas las reglas de negocio)
    const clasificacion = await ClasificadorTurno.clasificar(sedeId, datos);

    // Paso 3: Obtener o crear paciente
    let paciente = await prisma.paciente.findUnique({
      where: {
        tipo_documento_numero_documento: {
          tipo_documento: datos.tipo_documento,
          numero_documento: datos.numero_documento,
        },
      },
    });

    if (!paciente) {
      paciente = await prisma.paciente.create({
        data: {
          tipo_documento: datos.tipo_documento,
          numero_documento: datos.numero_documento,
          nombre_completo: datos.nombre_completo,
          fecha_nacimiento: new Date(datos.fecha_nacimiento),
          es_prioritario: clasificacion.es_prioritario,
          tipo_prioridad: clasificacion.tipo_prioridad,
          consentimiento: datos.consentimiento,
          consentimiento_ts: new Date(),
        },
      });
    } else if (
      paciente.es_prioritario !== clasificacion.es_prioritario ||
      paciente.tipo_prioridad !== clasificacion.tipo_prioridad
    ) {
      // Actualizar si cambió la prioridad
      paciente = await prisma.paciente.update({
        where: { id: paciente.id },
        data: {
          es_prioritario: clasificacion.es_prioritario,
          tipo_prioridad: clasificacion.tipo_prioridad,
        },
      });
    }

    // Paso 4: Generar código único
    const codigoTurno = await GeneradorCodigoTurno.generar(
      sedeId,
      clasificacion.tipo_cola,
      clasificacion.es_prioritario
    );

    // Paso 5: Estimar tiempo de espera
    const tiempoEstimado = await EstimadorTiempoAtencion.estimar(
      sedeId,
      clasificacion.tipo_cola,
      datos.tipo_servicio
    );

    // Paso 6: Crear turno en base de datos
    const turno = await prisma.turno.create({
      data: {
        sede_id: sedeId,
        paciente_id: paciente.id,
        codigo_turno: codigoTurno,
        tipo_cola: clasificacion.tipo_cola,
        tipo_servicio: datos.tipo_servicio,
        tiene_cita: datos.tiene_cita,
        numero_cita: datos.numero_cita,
        estado: "EN_ESPERA",
        es_prioritario: clasificacion.es_prioritario,
        tipo_prioridad: clasificacion.tipo_prioridad,
        fecha_turno: new Date(),
        tiempo_estimado: tiempoEstimado,
        observaciones: clasificacion.razon,
      },
      include: {
        paciente: true,
      },
    });

    // Paso 7: Registrar evento
    await this.registrarEvento(
      turno.id,
      null,
      "EN_ESPERA",
      "TURNO_CREADO",
      "SISTEMA",
      null,
      {
        clasificacion: clasificacion.tipo_cola,
        razon: clasificacion.razon,
      }
    );

    return this.mapearTurnoDTO(turno);
  }

  /**
   * Obtener turno por ID
   */
  static async obtenerPorId(turnoId: string): Promise<TurnoDTO> {
    const turno = await prisma.turno.findUnique({
      where: { id: turnoId },
      include: {
        paciente: true,
        modulo: true,
        consultorio: true,
      },
    });

    if (!turno) {
      throw new NotFoundError("Turno", turnoId);
    }

    return this.mapearTurnoDTO(turno);
  }

  /**
   * Obtener turno por código (usado por el paciente para ver su estado)
   */
  static async obtenerPorCodigo(
    sedeId: string,
    codigoTurno: string
  ): Promise<TurnoDTO> {
    const turno = await prisma.turno.findFirst({
      where: {
        sede_id: sedeId,
        codigo_turno: codigoTurno,
      },
      include: {
        paciente: true,
        modulo: true,
        consultorio: true,
      },
    });

    if (!turno) {
      throw new NotFoundError("Turno", codigoTurno);
    }

    return this.mapearTurnoDTO(turno);
  }

  /**
   * Obtener cola de admisiones
   */
  static async obtenerColaAdmisiones(
    sedeId: string,
    moduloId?: string
  ): Promise<ColaTurnosResponse> {
    const where: any = {
      sede_id: sedeId,
      tipo_cola: "ADMISIONES",
      estado: {
        in: ["EN_ESPERA", "LLAMADO", "LLEGO_MODULO", "EN_ADMISIONES"],
      },
    };

    if (moduloId) {
      where.modulo_id = moduloId;
    }

    const turnos = await prisma.turno.findMany({
      where,
      include: {
        paciente: true,
        modulo: true,
      },
      orderBy: [
        { es_prioritario: "desc" },
        { creado_en: "asc" },
      ],
    });

    // Calcular tiempo promedio de los completados hoy
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const manana = new Date(hoy);
    manana.setDate(manana.getDate() + 1);

    const completados = await prisma.turno.findMany({
      where: {
        sede_id: sedeId,
        tipo_cola: "ADMISIONES",
        estado: "COMPLETADO",
        creado_en: {
          gte: hoy,
          lt: manana,
        },
        tiempo_inicio_atencion: { not: null },
        tiempo_fin_atencion: { not: null },
      },
      select: {
        tiempo_inicio_atencion: true,
        tiempo_fin_atencion: true,
      },
    });

    let tiempoPromedio = 0;
    if (completados.length > 0) {
      const tiempoTotal = completados.reduce((sum, t) => {
        const inicio = t.tiempo_inicio_atencion!.getTime();
        const fin = t.tiempo_fin_atencion!.getTime();
        return sum + (fin - inicio) / 60000;
      }, 0);
      tiempoPromedio = Math.ceil(tiempoTotal / completados.length);
    }

    return {
      total: turnos.length,
      en_espera: turnos.filter((t) => t.estado === "EN_ESPERA").length,
      llamados: turnos.filter((t) => t.estado === "LLAMADO").length,
      turnos: turnos.map((t) => this.mapearTurnoDTO(t)),
      tiempo_promedio_minutos: tiempoPromedio,
    };
  }

  /**
   * Cambiar estado de un turno
   * Valida transiciones según la máquina de estados
   */
  static async cambiarEstado(
    turnoId: string,
    datos: CambiarEstadoTurnoInput,
    usuarioId: string,
    sedeId: string
  ): Promise<TurnoDTO> {
    const turno = await prisma.turno.findUnique({
      where: { id: turnoId },
      include: {
        paciente: true,
        modulo: true,
        consultorio: true,
      },
    });

    if (!turno) {
      throw new NotFoundError("Turno", turnoId);
    }

    // Validar que la transición es válida
    if (!validarTransicionEstado(turno.estado, datos.nuevo_estado)) {
      throw new BusinessLogicError(
        "TRANSICION_INVALIDA",
        `No se puede cambiar de ${turno.estado} a ${datos.nuevo_estado}`
      );
    }

    // Actualizar turno según el nuevo estado
    const update: any = {
      estado: datos.nuevo_estado,
      actualizado_en: new Date(),
    };

    switch (datos.nuevo_estado) {
      case "LLAMADO":
        update.tiempo_inicio_llamado = new Date();
        break;

      case "LLEGO_MODULO":
      case "LLEGO_CONSULTORIO":
        update.tiempo_llegada = new Date();
        break;

      case "EN_ADMISIONES":
      case "EN_CONSULTA":
        update.tiempo_inicio_atencion = new Date();
        break;

      case "COMPLETADO":
        update.tiempo_fin_atencion = new Date();
        break;

      case "DEVUELTO_ADMISIONES":
        update.razon_devolucion = datos.razon_devolucion;
        break;

      case "NO_SHOW":
        // Registrar que no se presentó
        update.observaciones = `No show - ${new Date().toLocaleString()}`;
        break;
    }

    // Si hay cambio de módulo o consultorio
    if (datos.modulo_id) {
      update.modulo_id = datos.modulo_id;
    }
    if (datos.consultorio_id) {
      update.consultorio_id = datos.consultorio_id;
    }

    // Realizar actualización
    const turnoActualizado = await prisma.turno.update({
      where: { id: turnoId },
      data: update,
      include: {
        paciente: true,
        modulo: true,
        consultorio: true,
      },
    });

    // Registrar evento
    await this.registrarEvento(
      turnoId,
      turno.estado,
      datos.nuevo_estado,
      this.mapearTipoEvento(datos.nuevo_estado),
      "ADMISIONES", // o "CONSULTORIO" según corresponda
      usuarioId,
      {
        modulo_id: datos.modulo_id,
        consultorio_id: datos.consultorio_id,
        observacion: datos.observacion,
      }
    );

    return this.mapearTurnoDTO(turnoActualizado);
  }

  /**
   * Derivar turno a un consultorio
   */
  static async derivar(
    turnoId: string,
    datos: DerivarTurnoInput,
    usuarioId: string
  ): Promise<TurnoDTO> {
    const turno = await prisma.turno.findUnique({
      where: { id: turnoId },
      include: {
        paciente: true,
        consultorio: true,
      },
    });

    if (!turno) {
      throw new NotFoundError("Turno", turnoId);
    }

    // Validar que el consultorio existe y pertenece a la misma sede
    const consultorio = await prisma.consultorio.findUnique({
      where: { id: datos.consultorio_id },
    });

    if (!consultorio) {
      throw new NotFoundError("Consultorio", datos.consultorio_id);
    }

    if (consultorio.sede_id !== turno.sede_id) {
      throw new BusinessLogicError(
        "CONSULTORIO_INVALIDO",
        "El consultorio no pertenece a la misma sede"
      );
    }

    // Actualizar turno
    const turnoActualizado = await prisma.turno.update({
      where: { id: turnoId },
      data: {
        estado: "DERIVADO_CONSULTORIO",
        consultorio_id: datos.consultorio_id,
        actualizado_en: new Date(),
      },
      include: {
        paciente: true,
        consultorio: true,
      },
    });

    // Registrar evento
    await this.registrarEvento(
      turnoId,
      "REGISTRADO",
      "DERIVADO_CONSULTORIO",
      "TURNO_DERIVADO",
      "ADMISIONES",
      usuarioId,
      {
        consultorio_id: datos.consultorio_id,
        consultorio_nombre: consultorio.nombre,
        observacion: datos.observacion,
      }
    );

    return this.mapearTurnoDTO(turnoActualizado);
  }

  /**
   * Reasignar turno a otro módulo de admisiones
   */
  static async reasignar(
    turnoId: string,
    datos: ReasignarTurnoInput,
    usuarioId: string
  ): Promise<TurnoDTO> {
    const turno = await prisma.turno.findUnique({
      where: { id: turnoId },
      include: {
        paciente: true,
        modulo: true,
      },
    });

    if (!turno) {
      throw new NotFoundError("Turno", turnoId);
    }

    // Validar que el módulo existe
    const modulo = await prisma.moduloAdmision.findUnique({
      where: { id: datos.modulo_id },
    });

    if (!modulo) {
      throw new NotFoundError("Módulo", datos.modulo_id);
    }

    if (modulo.sede_id !== turno.sede_id) {
      throw new BusinessLogicError(
        "MODULO_INVALIDO",
        "El módulo no pertenece a la misma sede"
      );
    }

    // Actualizar turno
    const turnoActualizado = await prisma.turno.update({
      where: { id: turnoId },
      data: {
        modulo_id: datos.modulo_id,
        actualizado_en: new Date(),
      },
      include: {
        paciente: true,
        modulo: true,
      },
    });

    // Registrar evento
    await this.registrarEvento(
      turnoId,
      turno.estado,
      turno.estado, // Estado no cambia, solo módulo
      "TURNO_REASIGNADO",
      "ADMISIONES",
      usuarioId,
      {
        modulo_origen: turno.modulo_id,
        modulo_destino: datos.modulo_id,
        observacion: datos.observacion,
      }
    );

    return this.mapearTurnoDTO(turnoActualizado);
  }

  /**
   * Devolver turno a admisiones desde consultorio
   */
  static async devolver(
    turnoId: string,
    datos: DevolverTurnoInput,
    usuarioId: string
  ): Promise<TurnoDTO> {
    const turno = await prisma.turno.findUnique({
      where: { id: turnoId },
      include: {
        paciente: true,
        consultorio: true,
      },
    });

    if (!turno) {
      throw new NotFoundError("Turno", turnoId);
    }

    if (turno.estado !== "EN_CONSULTA") {
      throw new BusinessLogicError(
        "ESTADO_INVALIDO",
        "Solo se pueden devolver turnos que están en consulta"
      );
    }

    // Actualizar turno
    const turnoActualizado = await prisma.turno.update({
      where: { id: turnoId },
      data: {
        estado: "DEVUELTO_ADMISIONES",
        razon_devolucion: datos.razon_devolucion,
        actualizado_en: new Date(),
      },
      include: {
        paciente: true,
      },
    });

    // Registrar evento
    await this.registrarEvento(
      turnoId,
      "EN_CONSULTA",
      "DEVUELTO_ADMISIONES",
      "TURNO_DEVUELTO",
      "CONSULTORIO",
      usuarioId,
      {
        razon: datos.razon_devolucion,
        observacion: datos.observacion,
      }
    );

    return this.mapearTurnoDTO(turnoActualizado);
  }

  /**
   * Cancelar turno
   */
  static async cancelar(
    turnoId: string,
    usuarioId?: string
  ): Promise<TurnoDTO> {
    const turno = await prisma.turno.findUnique({
      where: { id: turnoId },
      include: {
        paciente: true,
      },
    });

    if (!turno) {
      throw new NotFoundError("Turno", turnoId);
    }

    // Solo se pueden cancelar turnos en espera
    if (!["EN_ESPERA", "LLAMADO"].includes(turno.estado)) {
      throw new BusinessLogicError(
        "ESTADO_INVALIDO",
        "Solo se pueden cancelar turnos en espera o llamados"
      );
    }

    const turnoActualizado = await prisma.turno.update({
      where: { id: turnoId },
      data: {
        estado: "CANCELADO",
        actualizado_en: new Date(),
      },
      include: {
        paciente: true,
      },
    });

    // Registrar evento
    await this.registrarEvento(
      turnoId,
      turno.estado,
      "CANCELADO",
      "TURNO_CANCELADO",
      usuarioId ? "ADMISIONES" : "PACIENTE",
      usuarioId,
      {
        razon: "Cancelado por usuario",
      }
    );

    return this.mapearTurnoDTO(turnoActualizado);
  }

  // ========================================================================
  // UTILIDADES PRIVADAS
  // ========================================================================

  /**
   * Registrar evento de cambio de estado
   */
  private static async registrarEvento(
    turnoId: string,
    estadoAnterior: string | null,
    estadoNuevo: string,
    tipoEvento: TipoEventoTurno,
    fuente: FuenteEventoTurno,
    usuarioId: string | null,
    datosAdicionales?: any
  ): Promise<void> {
    try {
      await prisma.eventoTurno.create({
        data: {
          turno_id: turnoId,
          estado_anterior: estadoAnterior as any,
          estado_nuevo: estadoNuevo as any,
          tipo_evento: tipoEvento,
          fuente: fuente,
          usuario_id: usuarioId,
          datos_adicionales: datosAdicionales,
          timestamp: new Date(),
        },
      });
    } catch (error) {
      console.error("Error registrando evento", error);
      // No lanzar error, solo log
    }
  }

  /**
   * Mapear tipo de evento según estado
   */
  private static mapearTipoEvento(estado: string): TipoEventoTurno {
    const mapa: Record<string, TipoEventoTurno> = {
      EN_ESPERA: "TURNO_CREADO",
      LLAMADO: "TURNO_LLAMADO",
      LLEGO_MODULO: "TURNO_LLEGADA",
      LLEGO_CONSULTORIO: "TURNO_LLEGADA",
      EN_ADMISIONES: "TURNO_EN_ATENCION",
      EN_CONSULTA: "TURNO_EN_ATENCION",
      REGISTRADO: "TURNO_REGISTRADO",
      DERIVADO_CONSULTORIO: "TURNO_DERIVADO",
      DEVUELTO_ADMISIONES: "TURNO_DEVUELTO",
      COMPLETADO: "TURNO_COMPLETADO",
      CANCELADO: "TURNO_CANCELADO",
      NO_SHOW: "TURNO_NO_SHOW",
    };
    return mapa[estado] || "TURNO_CREADO";
  }

  /**
   * Mapear turno a DTO
   */
  private static mapearTurnoDTO(turno: any): TurnoDTO {
    return {
      id: turno.id,
      sede_id: turno.sede_id,
      codigo_turno: turno.codigo_turno,
      paciente: {
        nombre_completo: turno.paciente.nombre_completo,
        tipo_documento: turno.paciente.tipo_documento,
        numero_documento: turno.paciente.numero_documento,
      },
      tipo_cola: turno.tipo_cola,
      tipo_servicio: turno.tipo_servicio,
      estado: turno.estado,
      es_prioritario: turno.es_prioritario,
      tipo_prioridad: turno.tipo_prioridad,
      tiempo_estimado: turno.tiempo_estimado,
      modulo_id: turno.modulo_id,
      consultorio_id: turno.consultorio_id,
      observaciones: turno.observaciones,
      creado_en: turno.creado_en,
      actualizado_en: turno.actualizado_en,
    };
  }
}
