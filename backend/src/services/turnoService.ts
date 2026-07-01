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
import { TipoEventoTurno, FuenteEventoTurno, Prisma } from "@prisma/client";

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
    } else {
      // Actualizar nombre, fecha y prioridad si cambiaron — el paciente puede re-registrarse con datos correctos
      const nombreNuevo = datos.nombre_completo.trim().toUpperCase();
      const fechaNueva = new Date(datos.fecha_nacimiento);
      const cambioNombre = paciente.nombre_completo !== nombreNuevo;
      const cambioFecha = paciente.fecha_nacimiento.toISOString().slice(0, 10) !== fechaNueva.toISOString().slice(0, 10);
      const cambioPrioridad =
        paciente.es_prioritario !== clasificacion.es_prioritario ||
        paciente.tipo_prioridad !== clasificacion.tipo_prioridad;

      if (cambioNombre || cambioFecha || cambioPrioridad) {
        paciente = await prisma.paciente.update({
          where: { id: paciente.id },
          data: {
            nombre_completo: nombreNuevo,
            fecha_nacimiento: fechaNueva,
            es_prioritario: clasificacion.es_prioritario,
            tipo_prioridad: clasificacion.tipo_prioridad,
          },
        });
      }
    }

    const pacienteId = paciente.id;

    // Paso 4: Estimar tiempo de espera
    const tiempoEstimado = await EstimadorTiempoAtencion.estimar(
      sedeId,
      clasificacion.tipo_cola,
      datos.tipo_servicio
    );

    // Paso 5: Generar código + crear turno + registrar evento de forma atómica.
    // Si dos turnos del mismo prefijo/día se generan casi a la vez, se reintenta
    // recalculando el código (mitiga colisiones de numeración).
    let turno: any = null;
    const MAX_INTENTOS = 3;
    for (let intento = 0; intento < MAX_INTENTOS; intento++) {
      const codigoTurno = await GeneradorCodigoTurno.generar(
        sedeId,
        clasificacion.tipo_cola,
        clasificacion.es_prioritario
      );

      try {
        turno = await prisma.$transaction(async (tx) => {
          const creado = await tx.turno.create({
            data: {
              sede_id: sedeId,
              paciente_id: pacienteId,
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
              observaciones: [clasificacion.razon, datos.informacion_adicional].filter(Boolean).join(" | ") || null,
            },
            include: {
              paciente: true,
            },
          });

          await this.registrarEvento(
            tx,
            creado.id,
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

          return creado;
        });
        break; // éxito
      } catch (error: any) {
        // P2002 = violación de restricción única (código duplicado). Reintentar.
        if (error?.code === "P2002" && intento < MAX_INTENTOS - 1) {
          continue;
        }
        throw error;
      }
    }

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
      orderBy: { creado_en: "desc" },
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
        in: ["EN_ESPERA", "LLAMADO", "LLEGO_MODULO", "EN_ADMISIONES", "DEVUELTO_ADMISIONES"],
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
   * Valida transiciones según la máquina de estados.
   * El cambio de turno + el mantenimiento de turno_actual_id del módulo/consultorio
   * + el registro del evento se hacen de forma ATÓMICA (transacción).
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
        update.observaciones = `No se presentó - ${new Date().toLocaleString("es-CO")}`;
        break;
    }

    // Si hay cambio de módulo o consultorio
    if (datos.modulo_id) {
      update.modulo_id = datos.modulo_id;
    }
    if (datos.consultorio_id) {
      update.consultorio_id = datos.consultorio_id;
    }

    // Identificar módulo/consultorio afectado para mantener turno_actual_id
    const mId = (update.modulo_id as string | undefined) || turno.modulo_id;
    const cId = (update.consultorio_id as string | undefined) || turno.consultorio_id;
    const ocupaModulo = datos.nuevo_estado === "EN_ADMISIONES";
    const liberaModulo = ["REGISTRADO", "DERIVADO_CONSULTORIO", "EN_ESPERA", "NO_SHOW", "CANCELADO"].includes(datos.nuevo_estado);
    const ocupaConsultorio = datos.nuevo_estado === "EN_CONSULTA";
    const liberaConsultorio = ["COMPLETADO", "DEVUELTO_ADMISIONES"].includes(datos.nuevo_estado);

    // Realizar todo dentro de una transacción atómica
    const turnoActualizado = await prisma.$transaction(async (tx) => {
      const actualizado = await tx.turno.update({
        where: { id: turnoId },
        data: update,
        include: {
          paciente: true,
          modulo: true,
          consultorio: true,
        },
      });

      // Mantener turno_actual_id en módulo / consultorio (invariante de capacidad)
      if (ocupaModulo && mId) {
        await tx.moduloAdmision.update({
          where: { id: mId },
          data: { turno_actual_id: actualizado.id, turno_actual_inicio: new Date() },
        });
      }
      if (liberaModulo && mId) {
        await tx.moduloAdmision.update({
          where: { id: mId },
          data: { turno_actual_id: null, turno_actual_inicio: null },
        });
      }
      if (ocupaConsultorio && cId) {
        await tx.consultorio.update({
          where: { id: cId },
          data: { turno_actual_id: actualizado.id, turno_actual_inicio: new Date() },
        });
      }
      if (liberaConsultorio && cId) {
        await tx.consultorio.update({
          where: { id: cId },
          data: { turno_actual_id: null, turno_actual_inicio: null },
        });
      }

      await this.registrarEvento(
        tx,
        turnoId,
        turno.estado,
        datos.nuevo_estado,
        this.mapearTipoEvento(datos.nuevo_estado),
        "ADMISIONES",
        usuarioId,
        {
          modulo_id: datos.modulo_id,
          consultorio_id: datos.consultorio_id,
          observacion: datos.observacion,
        }
      );

      return actualizado;
    });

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

    // Validar la transición contra la máquina de estados (fuente única de verdad)
    if (!validarTransicionEstado(turno.estado, "DERIVADO_CONSULTORIO")) {
      throw new BusinessLogicError(
        "ESTADO_INVALIDO",
        `No se puede derivar un turno en estado ${turno.estado}`
      );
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

    // Actualizar turno + evento de forma atómica. Si el turno venía ocupando un
    // módulo de admisiones, se libera dentro de la misma transacción.
    const turnoActualizado = await prisma.$transaction(async (tx) => {
      const actualizado = await tx.turno.update({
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

      if (turno.modulo_id) {
        await tx.moduloAdmision.update({
          where: { id: turno.modulo_id },
          data: { turno_actual_id: null, turno_actual_inicio: null },
        });
      }

      await this.registrarEvento(
        tx,
        turnoId,
        turno.estado,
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

      return actualizado;
    });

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

    // Actualizar turno + evento de forma atómica
    const turnoActualizado = await prisma.$transaction(async (tx) => {
      const actualizado = await tx.turno.update({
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

      await this.registrarEvento(
        tx,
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

      return actualizado;
    });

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

    if (!validarTransicionEstado(turno.estado, "DEVUELTO_ADMISIONES")) {
      throw new BusinessLogicError(
        "ESTADO_INVALIDO",
        "Solo se pueden devolver turnos que están en consulta"
      );
    }

    // Actualizar turno + liberar consultorio + evento de forma atómica
    const turnoActualizado = await prisma.$transaction(async (tx) => {
      const actualizado = await tx.turno.update({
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

      if (turno.consultorio_id) {
        await tx.consultorio.update({
          where: { id: turno.consultorio_id },
          data: { turno_actual_id: null, turno_actual_inicio: null },
        });
      }

      await this.registrarEvento(
        tx,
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

      return actualizado;
    });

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

    // Validar la transición a CANCELADO contra la máquina de estados
    if (!validarTransicionEstado(turno.estado, "CANCELADO")) {
      throw new BusinessLogicError(
        "ESTADO_INVALIDO",
        `No se puede cancelar un turno en estado ${turno.estado}`
      );
    }

    // Actualizar turno + liberar módulo/consultorio + evento de forma atómica
    const turnoActualizado = await prisma.$transaction(async (tx) => {
      const actualizado = await tx.turno.update({
        where: { id: turnoId },
        data: {
          estado: "CANCELADO",
          actualizado_en: new Date(),
        },
        include: {
          paciente: true,
        },
      });

      if (turno.modulo_id) {
        await tx.moduloAdmision.update({
          where: { id: turno.modulo_id },
          data: { turno_actual_id: null, turno_actual_inicio: null },
        });
      }
      if (turno.consultorio_id) {
        await tx.consultorio.update({
          where: { id: turno.consultorio_id },
          data: { turno_actual_id: null, turno_actual_inicio: null },
        });
      }

      await this.registrarEvento(
        tx,
        turnoId,
        turno.estado,
        "CANCELADO",
        "TURNO_CANCELADO",
        usuarioId ? "ADMISIONES" : "PACIENTE",
        usuarioId ?? null,
        {
          razon: "Cancelado por usuario",
        }
      );

      return actualizado;
    });

    return this.mapearTurnoDTO(turnoActualizado);
  }

  // ========================================================================
  // UTILIDADES PRIVADAS
  // ========================================================================

  /**
   * Registrar evento de cambio de estado.
   * Recibe el cliente de transacción (tx) para que el evento se confirme/revierta
   * junto con el cambio de estado del turno (auditoría atómica).
   */
  private static async registrarEvento(
    client: Prisma.TransactionClient,
    turnoId: string,
    estadoAnterior: string | null,
    estadoNuevo: string,
    tipoEvento: TipoEventoTurno,
    fuente: FuenteEventoTurno,
    usuarioId: string | null,
    datosAdicionales?: any
  ): Promise<void> {
    await client.eventoTurno.create({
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
  }

  /**
   * Mapear tipo de evento según estado
   */
  private static mapearTipoEvento(estado: string): TipoEventoTurno {
    const mapa: Record<string, TipoEventoTurno> = {
      EN_ESPERA: "TURNO_CREADO",
      LLAMADO: "TURNO_LLAMADO",
      LLAMADO_CONSULTORIO: "TURNO_LLAMADO",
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
        fecha_nacimiento: turno.paciente.fecha_nacimiento,
      },
      tipo_cola: turno.tipo_cola,
      tipo_servicio: turno.tipo_servicio,
      tiene_cita: turno.tiene_cita,
      numero_cita: turno.numero_cita,
      estado: turno.estado,
      es_prioritario: turno.es_prioritario,
      tipo_prioridad: turno.tipo_prioridad,
      tiempo_estimado: turno.tiempo_estimado,
      modulo_id: turno.modulo_id,
      consultorio_id: turno.consultorio_id,
      consultorio: turno.consultorio ? { id: turno.consultorio.id, nombre: turno.consultorio.nombre } : undefined,
      observaciones: turno.observaciones,
      creado_en: turno.creado_en,
      actualizado_en: turno.actualizado_en,
    };
  }
}
