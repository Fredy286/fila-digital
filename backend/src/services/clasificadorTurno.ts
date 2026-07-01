// backend/src/services/clasificadorTurno.ts
// Motor de clasificación de turnos - Reglas de negocio

import { TipoColaTurno, TipoPrioridad, Turno } from "@prisma/client";
import { CrearTurnoInput } from "../schemas/validation";
import { prisma } from "../lib/prisma";
import { BusinessLogicError } from "../types";

interface ResultadoClasificacion {
  tipo_cola: TipoColaTurno;
  es_prioritario: boolean;
  tipo_prioridad: TipoPrioridad;
  razon: string;
  requiere_documentacion: boolean;
}

// ============================================================================
// REGLAS DE NEGOCIO DE CLASIFICACIÓN
// ============================================================================

/**
 * Clasificador de turnos — Implementa reglas RN-01 a RN-07
 *
 * Reglas:
 * RN-01: Sin cita → admisiones
 * RN-02: Servicio administrativo → admisiones
 * RN-03: Cita válida + servicio directo → consultorio directo
 * RN-04: Prioritario → frente de cola
 * RN-05: Turno duplicado en < 4h → mostrar existente
 * RN-06: Sistema cerrado → bloquear
 * RN-07: Límite diario → bloquear
 */

export class ClasificadorTurno {
  // Servicios que SIEMPRE van a admisiones (sin importar si tiene cita)
  private static readonly SERVICIOS_ADMINISTRATIVOS = [
    "Trámites administrativos",
    "Afiliaciones",
    "TRAMITE",
    "ADMISIONES",
  ];

  /**
   * RN-01: Paciente sin cita → admisiones
   */
  static esSinCita(datos: CrearTurnoInput): boolean {
    return !datos.tiene_cita;
  }

  /**
   * RN-02: Servicio administrativo → admisiones
   */
  static esServicioAdministrativo(tipoServicio: string): boolean {
    return this.SERVICIOS_ADMINISTRATIVOS.includes(tipoServicio);
  }

  /**
   * RN-04: Determinar prioridad
   */
  static determinarPrioridad(datos: CrearTurnoInput): {
    es_prioritario: boolean;
    tipo_prioridad: TipoPrioridad;
  } {
    if (!datos.es_prioritario) {
      return {
        es_prioritario: false,
        tipo_prioridad: "NINGUNO",
      };
    }

    // Validar que el tipo de prioridad sea válido
    const tipoPrioridad =
      datos.tipo_prioridad || ("NINGUNO" as TipoPrioridad);

    // Un turno marcado como prioritario DEBE tener una razón de prioridad válida.
    // Evita que es_prioritario=true con tipo_prioridad=NINGUNO salte la fila sin justificación.
    if (tipoPrioridad === "NINGUNO") {
      throw new BusinessLogicError(
        "PRIORIDAD_INVALIDA",
        "Debe seleccionar un tipo de prioridad válido (adulto mayor, materna o discapacidad) para marcar el turno como prioritario."
      );
    }

    // ADULTO_MAYOR: >= 60 años
    if (tipoPrioridad === "ADULTO_MAYOR") {
      const fechaNacimiento = new Date(datos.fecha_nacimiento);
      const hoy = new Date();
      const edad =
        hoy.getFullYear() -
        fechaNacimiento.getFullYear() -
        (hoy.getMonth() < fechaNacimiento.getMonth() ||
        (hoy.getMonth() === fechaNacimiento.getMonth() &&
          hoy.getDate() < fechaNacimiento.getDate())
          ? 1
          : 0);

      if (edad < 60) {
        throw new BusinessLogicError(
          "PRIORIDAD_INVALIDA",
          "Debe tener 60 años o más para prioridad adulto mayor"
        );
      }
    }

    return {
      es_prioritario: true,
      tipo_prioridad: tipoPrioridad,
    };
  }

  /**
   * RN-05: Detectar turno duplicado en las últimas 4 horas
   */
  static async detectarDuplicado(
    sedeId: string,
    tipoDocumento: string,
    numeroDocumento: string
  ): Promise<Turno | null> {
    const hace4horas = new Date(Date.now() - 4 * 60 * 60 * 1000);

    const turnoExistente = await prisma.turno.findFirst({
      where: {
        sede_id: sedeId,
        paciente: {
          tipo_documento: tipoDocumento as any,
          numero_documento: numeroDocumento,
        },
        creado_en: {
          gte: hace4horas,
        },
        estado: {
          in: [
            "EN_ESPERA",
            "LLAMADO",
            "LLEGO_MODULO",
            "EN_ADMISIONES",
            "REGISTRADO",
            "DERIVADO_CONSULTORIO",
            "LLAMADO_CONSULTORIO",
            "LLEGO_CONSULTORIO",
            "EN_CONSULTA",
          ],
        },
      },
      include: {
        paciente: true,
      },
    });

    return turnoExistente;
  }

  /**
   * RN-06: Verificar si el sistema está abierto
   */
  static async verificarSistemaAbierto(sedeId: string): Promise<boolean> {
    const configuracion = await prisma.configuracionSede.findMany({
      where: { sede_id: sedeId },
    });

    const configMap = Object.fromEntries(
      configuracion.map((c) => [c.clave, c.valor])
    );

    const horaApertura = configMap["horario_inicio"] || configMap["horario_apertura"] || "07:00";
    const horaCierre = configMap["horario_fin"] || configMap["horario_cierre"] || "17:00";

    const ahora = new Date();
    const horaActual = `${String(ahora.getHours()).padStart(2, "0")}:${String(
      ahora.getMinutes()
    ).padStart(2, "0")}`;

    // Verificar rango horario
    if (horaActual < horaApertura || horaActual > horaCierre) {
      return false;
    }

    // Verificar día hábil
    const diasAtencion = configMap["dias_atencion"];
    if (diasAtencion) {
      try {
        const dias: string[] = JSON.parse(diasAtencion);
        const nombreDiaActual = [
          "domingo",
          "lunes",
          "martes",
          "miercoles",
          "jueves",
          "viernes",
          "sabado",
        ][ahora.getDay()];

        // Normalizar tildes para comparación
        const normalizar = (s: string) =>
          s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

        const diasNorm = dias.map(normalizar);
        if (!diasNorm.includes(normalizar(nombreDiaActual))) {
          return false;
        }
      } catch (e) {
        // Error parseando, asumir que está abierto
        return true;
      }
    }

    return true;
  }

  /**
   * RN-07: Verificar límite de turnos del día
   */
  static async verificarLimiteDiario(sedeId: string): Promise<{
    permitido: boolean;
    actuales: number;
    limite: number;
  }> {
    const configuracion = await prisma.configuracionSede.findUnique({
      where: {
        sede_id_clave: {
          sede_id: sedeId,
          clave: "limite_turnos_diarios",
        },
      },
    });

    const limite = parseInt(configuracion?.valor || "200", 10);

    // Contar turnos creados hoy
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const manana = new Date(hoy);
    manana.setDate(manana.getDate() + 1);

    const actuales = await prisma.turno.count({
      where: {
        sede_id: sedeId,
        creado_en: {
          gte: hoy,
          lt: manana,
        },
      },
    });

    return {
      permitido: actuales < limite,
      actuales,
      limite,
    };
  }

  /**
   * FUNCIÓN PRINCIPAL: Clasificar un turno
   * Aplica todas las reglas y retorna la clasificación
   */
  static async clasificar(
    sedeId: string,
    datos: CrearTurnoInput
  ): Promise<ResultadoClasificacion> {
    // Validación 0: Límite de 5 turnos por persona al día (RN-08)
    const hoyInicio = new Date();
    hoyInicio.setHours(0, 0, 0, 0);
    const mananaInicio = new Date(hoyInicio);
    mananaInicio.setDate(mananaInicio.getDate() + 1);

    const turnosHoyPaciente = await prisma.turno.count({
      where: {
        sede_id: sedeId,
        paciente: {
          tipo_documento: datos.tipo_documento as any,
          numero_documento: datos.numero_documento,
        },
        creado_en: { gte: hoyInicio, lt: mananaInicio },
        // Los turnos cancelados no consumen el cupo diario del paciente
        estado: { not: "CANCELADO" },
      },
    });

    if (turnosHoyPaciente >= 5) {
      throw new BusinessLogicError(
        "LIMITE_TURNOS_PERSONA",
        "Ha alcanzado el límite de 5 turnos por día. Intente nuevamente mañana."
      );
    }

    // Validación 1: Detectar duplicados (RN-05)
    const turnoExistente = await this.detectarDuplicado(
      sedeId,
      datos.tipo_documento,
      datos.numero_documento
    );

    if (turnoExistente) {
      throw new BusinessLogicError(
        "TURNO_DUPLICADO",
        `Ya existe un turno activo con este documento: ${turnoExistente.codigo_turno}. Espere a que termine o cancele el anterior.`,
        );
    }

    // Validación 2: Sistema abierto (RN-06)
    const sistemaAbierto = await this.verificarSistemaAbierto(sedeId);
    if (!sistemaAbierto) {
      throw new BusinessLogicError(
        "SISTEMA_CERRADO",
        "El sistema está cerrado en este momento. Por favor consulte el horario de atención."
      );
    }

    // Validación 3: Límite diario (RN-07)
    const { permitido: limitePasado, actuales, limite } =
      await this.verificarLimiteDiario(sedeId);

    if (!limitePasado) {
      throw new BusinessLogicError(
        "LIMITE_DIARIO_ALCANZADO",
        `Se alcanzó el límite de turnos diarios (${limite}). Intente mañana.`,
        );
    }

    // Determinar prioridad (RN-04)
    const { es_prioritario, tipo_prioridad } = this.determinarPrioridad(datos);

    // Clasificar en cola (RN-01, RN-02, RN-03)
    let tipo_cola: TipoColaTurno;
    let requiere_documentacion = true;
    let razon = "";

    // Servicios administrativos siempre a admisiones (RN-02)
    if (this.esServicioAdministrativo(datos.tipo_servicio)) {
      tipo_cola = "ADMISIONES";
      razon = "RN-02: Trámite o consulta administrativa requiere pasar por admisiones";
      requiere_documentacion = true;
    }
    // Cita programada → va directo a lista de espera de consultorio (RN-03)
    // Admisiones solo verá la info y la registrará, sin que el paciente tenga que esperar en fila
    else if (datos.tiene_cita) {
      tipo_cola = "CONSULTORIO_DIRECTO";
      razon =
        "RN-03: Cita programada — el paciente espera sentado y admisiones lo registra y asigna a consultorio";
      requiere_documentacion = false;
    }
    // Sin cita → va a cola de admisiones (RN-01)
    else {
      tipo_cola = "ADMISIONES";
      razon = "RN-01: Sin cita programada — debe pasar por ventanilla de admisiones";
      requiere_documentacion = true;
    }

    return {
      tipo_cola,
      es_prioritario,
      tipo_prioridad,
      razon,
      requiere_documentacion,
    };
  }
}

// ============================================================================
// GENERADOR DE CÓDIGO DE TURNO
// ============================================================================

export class GeneradorCodigoTurno {
  /**
   * Generar código único de turno basado en configuración de sede
   * Formato: [PREFIJO]-[NÚMERO de 3 dígitos]
   * Ejemplo: A-001, C-042, PA-010
   */
  static async generar(
    sedeId: string,
    tipoCola: TipoColaTurno,
    esPrioritario: boolean
  ): Promise<string> {
    const configuracion = await prisma.configuracionSede.findMany({
      where: { sede_id: sedeId },
    });

    const configMap = Object.fromEntries(
      configuracion.map((c) => [c.clave, c.valor])
    );

    // Obtener prefijos configurados
    let prefijo: string;

    if (esPrioritario) {
      prefijo = configMap["prefijo_prioritario"] || "P";
    } else if (tipoCola === "ADMISIONES") {
      prefijo = configMap["prefijo_admisiones"] || "A";
    } else {
      prefijo = configMap["prefijo_consultorio"] || "C";
    }

    // Obtener número siguiente
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const manana = new Date(hoy);
    manana.setDate(manana.getDate() + 1);

    // Traer TODOS los códigos del prefijo del día y tomar el máximo numérico real.
    // (Antes se usaba el turno más reciente por fecha, lo que producía colisiones
    //  tras el reinicio 999->1 o si los registros se reordenaban.)
    const turnosDelDia = await prisma.turno.findMany({
      where: {
        sede_id: sedeId,
        codigo_turno: {
          startsWith: `${prefijo}-`,
        },
        creado_en: {
          gte: hoy,
          lt: manana,
        },
      },
      select: { codigo_turno: true },
    });

    let maxNumero = 0;
    for (const t of turnosDelDia) {
      const n = parseInt(t.codigo_turno.split("-")[1] || "0", 10);
      if (!isNaN(n) && n > maxNumero) maxNumero = n;
    }

    // Al llegar a 999 vuelve a 001 (los primeros ya fueron atendidos y borrados)
    const numero = maxNumero >= 999 ? 1 : maxNumero + 1;

    const codigoTurno = `${prefijo}-${String(numero).padStart(3, "0")}`;

    return codigoTurno;
  }
}

// ============================================================================
// ESTIMADOR DE TIEMPO
// ============================================================================

export class EstimadorTiempoAtencion {
  /**
   * Calcular tiempo estimado de espera basado en:
   * 1. Posición en la cola
   * 2. Tiempo promedio de atención en el módulo/consultorio hoy
   * 3. Histórico de los últimos 30 días si no hay datos de hoy
   */
  static async estimar(
    sedeId: string,
    tipoCola: "ADMISIONES" | "CONSULTORIO_DIRECTO",
    tipoServicio: string
  ): Promise<number> {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const manana = new Date(hoy);
    manana.setDate(manana.getDate() + 1);

    // Obtener turnos en espera en la cola
    const turnosEnEspera = await prisma.turno.count({
      where: {
        sede_id: sedeId,
        tipo_cola: tipoCola,
        estado: "EN_ESPERA",
        creado_en: {
          gte: hoy,
          lt: manana,
        },
      },
    });

    // Obtener tiempo promedio de atención de hoy
    const tiemposHoy = await prisma.turno.findMany({
      where: {
        sede_id: sedeId,
        tipo_cola: tipoCola,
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

    let tiempoPromedio: number;

    if (tiemposHoy.length > 0) {
      // Calcular promedio del día
      const tiemposTotales = tiemposHoy
        .map((t) => {
          const inicio = t.tiempo_inicio_atencion!.getTime();
          const fin = t.tiempo_fin_atencion!.getTime();
          return (fin - inicio) / 60000; // convertir a minutos
        })
        .reduce((a, b) => a + b, 0);

      tiempoPromedio = Math.ceil(tiemposTotales / tiemposHoy.length);
    } else {
      // Usar histórico de últimos 30 días
      const hace30dias = new Date();
      hace30dias.setDate(hace30dias.getDate() - 30);

      const tiemposHistorico = await prisma.turno.findMany({
        where: {
          sede_id: sedeId,
          tipo_cola: tipoCola,
          estado: "COMPLETADO",
          creado_en: {
            gte: hace30dias,
          },
          tiempo_inicio_atencion: { not: null },
          tiempo_fin_atencion: { not: null },
        },
        select: {
          tiempo_inicio_atencion: true,
          tiempo_fin_atencion: true,
        },
      });

      if (tiemposHistorico.length > 0) {
        const tiemposTotales = tiemposHistorico
          .map((t) => {
            const inicio = t.tiempo_inicio_atencion!.getTime();
            const fin = t.tiempo_fin_atencion!.getTime();
            return (fin - inicio) / 60000;
          })
          .reduce((a, b) => a + b, 0);

        tiempoPromedio = Math.ceil(tiemposTotales / tiemposHistorico.length);
      } else {
        // Default según tipo de servicio
        const tiemposDefault: Record<string, number> = {
          "Laboratorio clínico": 5,
          "Imágenes diagnósticas": 10,
          "Consulta externa programada": 15,
          "Medicina general": 15,
          Especialistas: 20,
          "Trámites administrativos": 10,
          Afiliaciones: 8,
          "Urgencias ambulatorias": 20,
          "Salud oral": 20,
        };
        tiempoPromedio = tiemposDefault[tipoServicio] || 15;
      }
    }

    // Calcular tiempo total: (posición en cola * tiempo promedio) + buffer
    const tiempoTotal = (turnosEnEspera + 1) * tiempoPromedio;

    return Math.min(tiempoTotal, 180); // Máximo 3 horas de estimación
  }
}
