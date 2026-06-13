// backend/src/services/auditLogService.ts
// Servicio de auditoría — Cumplimiento de HABEAS DATA (Ley 1581 de 2012)

import { prisma } from "../lib/prisma";
import { AuditLogDTO } from "../types";

interface LogAuditData {
  usuario_id?: string;
  sede_id?: string;
  accion: string;
  entidad: string;
  entidad_id: string;
  datos_antes?: any;
  datos_despues?: any;
  ip_origen?: string;
  user_agent?: string;
  metodo_http?: string;
  endpoint_api?: string;
  status_respuesta?: number;
}

// ============================================================================
// AUDIT LOG SERVICE
// ============================================================================

export class AuditLogService {
  /**
   * Registrar una acción en el audit log
   * Cumple con HABEAS DATA: Artículo 6 (Tratamiento de datos)
   */
  static async log(datos: LogAuditData): Promise<void> {
    try {
      // Sanitizar datos sensibles antes de guardar
      const datosSanitizados = this.sanitizarDatos(datos);

      await prisma.auditLog.create({
        data: {
          usuario_id: datosSanitizados.usuario_id,
          sede_id: datosSanitizados.sede_id,
          accion: datosSanitizados.accion,
          entidad: datosSanitizados.entidad,
          entidad_id: datosSanitizados.entidad_id,
          datos_antes: datosSanitizados.datos_antes,
          datos_despues: datosSanitizados.datos_despues,
          ip_origen: datosSanitizados.ip_origen,
          user_agent: datosSanitizados.user_agent,
          metodo_http: datosSanitizados.metodo_http,
          endpoint_api: datosSanitizados.endpoint_api,
          status_respuesta: datosSanitizados.status_respuesta,
          timestamp: new Date(),
        },
      });
    } catch (error) {
      console.error("Error registrando audit log:", error);
      // No lanzar error — audit log no debe romper la operación
    }
  }

  /**
   * Registrar acceso a datos personales
   * HABEAS DATA: Artículo 8 (Información Carácter Reservado)
   */
  static async registrarAccesoDatos(
    usuarioId: string,
    sedeId: string,
    tipoDocumento: string,
    numeroDocumento: string,
    razon: string,
    ipOrigen: string
  ): Promise<void> {
    await this.log({
      usuario_id: usuarioId,
      sede_id: sedeId,
      accion: "ACCESO_DATOS_PERSONALES",
      entidad: "paciente",
      entidad_id: `${tipoDocumento}-${numeroDocumento}`,
      datos_antes: undefined,
      datos_despues: {
        razon: razon,
        timestamp: new Date(),
      },
      ip_origen: ipOrigen,
      metodo_http: "GET",
    });
  }

  /**
   * Registrar actualización de datos personales
   * HABEAS DATA: Artículo 12 (Derecho a la Actualización)
   */
  static async registrarActualizacionDatos(
    usuarioId: string,
    sedeId: string,
    pacienteId: string,
    camposAntes: any,
    camposDespues: any,
    ipOrigen: string
  ): Promise<void> {
    await this.log({
      usuario_id: usuarioId,
      sede_id: sedeId,
      accion: "ACTUALIZACION_DATOS_PERSONALES",
      entidad: "paciente",
      entidad_id: pacienteId,
      datos_antes: this.extraerCamposSensibles(camposAntes),
      datos_despues: this.extraerCamposSensibles(camposDespues),
      ip_origen: ipOrigen,
    });
  }

  /**
   * Registrar solicitud de supresión (derecho al olvido)
   * HABEAS DATA: Artículo 16 (Derecho a la Supresión)
   */
  static async registrarSupresionDatos(
    usuarioId: string,
    sedeId: string,
    pacienteId: string,
    razon: string,
    ipOrigen: string
  ): Promise<void> {
    await this.log({
      usuario_id: usuarioId,
      sede_id: sedeId,
      accion: "SOLICITUD_SUPRESION_DATOS",
      entidad: "paciente",
      entidad_id: pacienteId,
      datos_despues: {
        razon: razon,
        timestamp: new Date(),
      },
      ip_origen: ipOrigen,
    });
  }

  /**
   * Obtener historial de accesos a datos de un paciente
   * Para cumplir con solicitudes HABEAS DATA del paciente
   */
  static async obtenerHistorialAccesosPaciente(
    pacienteId: string,
    fechaDesde: Date = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) // últimos 90 días
  ): Promise<AuditLogDTO[]> {
    const logs = await prisma.auditLog.findMany({
      where: {
        entidad_id: pacienteId,
        accion: {
          in: ["ACCESO_DATOS_PERSONALES", "ACTUALIZACION_DATOS_PERSONALES"],
        },
        timestamp: {
          gte: fechaDesde,
        },
      },
      orderBy: {
        timestamp: "desc",
      },
      take: 1000, // Límite de seguridad
    });

    return logs.map((log) => ({
      id: log.id,
      usuario_id: log.usuario_id,
      accion: log.accion,
      entidad: log.entidad,
      entidad_id: log.entidad_id,
      ip_origen: log.ip_origen,
      timestamp: log.timestamp,
    }));
  }

  /**
   * Generar reporte de cumplimiento HABEAS DATA
   * Muestra todas las acciones sobre datos personales en un período
   */
  static async generarReporteCumplimiento(
    sedeId: string,
    fechaDesde: Date,
    fechaHasta: Date
  ): Promise<{
    total_accesos: number;
    accesos_por_accion: Record<string, number>;
    usuarios_con_acceso: string[];
    ips_unicas: string[];
  }> {
    const logs = await prisma.auditLog.findMany({
      where: {
        sede_id: sedeId,
        timestamp: {
          gte: fechaDesde,
          lte: fechaHasta,
        },
        accion: {
          in: [
            "ACCESO_DATOS_PERSONALES",
            "ACTUALIZACION_DATOS_PERSONALES",
            "SOLICITUD_SUPRESION_DATOS",
          ],
        },
      },
    });

    // Contar por acción
    const accionesMap = new Map<string, number>();
    const usuariosSet = new Set<string>();
    const ipsSet = new Set<string>();

    for (const log of logs) {
      accionesMap.set(log.accion, (accionesMap.get(log.accion) || 0) + 1);
      if (log.usuario_id) {
        usuariosSet.add(log.usuario_id);
      }
      if (log.ip_origen) {
        ipsSet.add(log.ip_origen);
      }
    }

    return {
      total_accesos: logs.length,
      accesos_por_accion: Object.fromEntries(accionesMap),
      usuarios_con_acceso: Array.from(usuariosSet),
      ips_unicas: Array.from(ipsSet),
    };
  }

  /**
   * Obtener logs de un usuario (para auditoría interna)
   */
  static async obtenerLogsPorUsuario(
    usuarioId: string,
    sedeId?: string,
    limite: number = 500
  ): Promise<AuditLogDTO[]> {
    const logs = await prisma.auditLog.findMany({
      where: {
        usuario_id: usuarioId,
        ...(sedeId && { sede_id: sedeId }),
      },
      orderBy: {
        timestamp: "desc",
      },
      take: limite,
    });

    return logs.map((log) => ({
      id: log.id,
      usuario_id: log.usuario_id,
      accion: log.accion,
      entidad: log.entidad,
      entidad_id: log.entidad_id,
      ip_origen: log.ip_origen,
      timestamp: log.timestamp,
    }));
  }

  /**
   * Obtener logs de un turno (para trazabilidad completa)
   */
  static async obtenerLogsPorTurno(
    turnoId: string
  ): Promise<AuditLogDTO[]> {
    const logs = await prisma.auditLog.findMany({
      where: {
        entidad: "turno",
        entidad_id: turnoId,
      },
      orderBy: {
        timestamp: "desc",
      },
    });

    return logs.map((log) => ({
      id: log.id,
      usuario_id: log.usuario_id,
      accion: log.accion,
      entidad: log.entidad,
      entidad_id: log.entidad_id,
      ip_origen: log.ip_origen,
      timestamp: log.timestamp,
    }));
  }

  /**
   * Detectar accesos anómalos (múltiples accesos en poco tiempo, IPs sospechosas)
   */
  static async detectarAnomalias(
    sedeId: string,
    ventanaMinutos: number = 5
  ): Promise<any[]> {
    const hace5min = new Date(Date.now() - ventanaMinutos * 60 * 1000);

    const accesosRecientes = await prisma.auditLog.findMany({
      where: {
        sede_id: sedeId,
        timestamp: {
          gte: hace5min,
        },
      },
    });

    // Agrupar por usuario
    const accesosPorUsuario = new Map<string, any[]>();

    for (const log of accesosRecientes) {
      if (log.usuario_id) {
        if (!accesosPorUsuario.has(log.usuario_id)) {
          accesosPorUsuario.set(log.usuario_id, []);
        }
        accesosPorUsuario.get(log.usuario_id)!.push(log);
      }
    }

    // Detectar anomalías
    const anomalias = [];

    for (const [usuarioId, logs] of accesosPorUsuario.entries()) {
      if (logs.length > 20) {
        // Más de 20 acciones en 5 minutos es sospechoso
        anomalias.push({
          tipo: "ACCIONES_FRECUENTES",
          usuario_id: usuarioId,
          cantidad: logs.length,
          ventana_minutos: ventanaMinutos,
        });
      }

      // Detectar IPs múltiples
      const ips = new Set(logs.map((l) => l.ip_origen).filter(Boolean));
      if (ips.size > 1) {
        anomalias.push({
          tipo: "MULTIPLES_IPS",
          usuario_id: usuarioId,
          ips: Array.from(ips),
        });
      }
    }

    return anomalias;
  }

  // ========================================================================
  // UTILIDADES PRIVADAS
  // ========================================================================

  /**
   * Sanitizar datos sensibles antes de almacenar
   * No guardar contraseñas, tokens, o números de documento completos
   */
  private static sanitizarDatos(datos: LogAuditData): LogAuditData {
    const sanitizado = { ...datos };

    // Remover campos sensibles
    const camposSensibles = [
      "passwordHash",
      "password",
      "token",
      "refreshToken",
      "numero_documento", // Solo guardar tipo, no el número completo
    ];

    for (const campo of camposSensibles) {
      if (sanitizado.datos_antes && sanitizado.datos_antes[campo]) {
        sanitizado.datos_antes[campo] = "[REDACTADO]";
      }
      if (sanitizado.datos_despues && sanitizado.datos_despues[campo]) {
        sanitizado.datos_despues[campo] = "[REDACTADO]";
      }
    }

    // Enmascarar IP (últimos octetos)
    if (sanitizado.ip_origen) {
      const partes = sanitizado.ip_origen.split(".");
      if (partes.length === 4) {
        sanitizado.ip_origen = `${partes[0]}.${partes[1]}.x.x`;
      }
    }

    // Limitar user_agent
    if (sanitizado.user_agent && sanitizado.user_agent.length > 500) {
      sanitizado.user_agent = sanitizado.user_agent.substring(0, 500);
    }

    return sanitizado;
  }

  /**
   * Extraer solo campos relevantes para auditoría
   */
  private static extraerCamposSensibles(datos: any): any {
    if (!datos) return undefined;

    const relevantes: Record<string, any> = {};
    const camposPermitidos = [
      "nombre_completo",
      "email",
      "telefono",
      "estado",
      "rol",
    ];

    for (const campo of camposPermitidos) {
      if (datos[campo] !== undefined) {
        relevantes[campo] = datos[campo];
      }
    }

    return Object.keys(relevantes).length > 0 ? relevantes : undefined;
  }
}

// ============================================================================
// MIDDLEWARE DE AUDITORÍA
// ============================================================================

/**
 * Middleware que registra automáticamente los logs de cambios en turnos
 */
export function auditMiddleware() {
  return async (request: any, reply: any) => {
    // Adjuntar función al request para que los servicios puedan registrar logs
    request.audit = {
      log: async (datos: any) => {
        await AuditLogService.log({
          ...datos,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: request.method,
          endpoint_api: request.url,
          status_respuesta: reply.statusCode,
        });
      },
    };
  };
}
