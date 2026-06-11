// backend/src/schemas/validation.ts
// Esquemas Zod — Validación de datos de entrada (source of truth para client + server)

import { z } from "zod";
import { TipoDocumento, TipoPrioridad, EstadoTurno } from "@prisma/client";

// ============================================================================
// UTILIDADES
// ============================================================================

// Validar fecha de nacimiento (no futuro, no menor de edad para ciertos servicios)
const fechaNacimientoSchema = z.coerce
  .date()
  .max(new Date(), "Fecha de nacimiento no puede ser en el futuro")
  .refine(
    (date) => {
      const hoy = new Date();
      const edad =
        hoy.getFullYear() -
        date.getFullYear() -
        (hoy.getMonth() < date.getMonth() ||
        (hoy.getMonth() === date.getMonth() &&
          hoy.getDate() < date.getDate())
          ? 1
          : 0);
      return edad >= 0; // Edad válida
    },
    "Edad calculada no es válida"
  );

// Validar número de documento (sin espacios, solo números)
const numeroDocumentoSchema = z
  .string()
  .min(5, "Número de documento muy corto")
  .max(20, "Número de documento muy largo")
  .regex(/^\d+$/, "El número de documento debe contener solo dígitos")
  .transform((val) => val.trim());

// Email básico
const emailSchema = z
  .string()
  .email("Email inválido")
  .toLowerCase()
  .trim();

// Contraseña (mínimos de seguridad)
const passwordSchema = z
  .string()
  .min(8, "Contraseña debe tener al menos 8 caracteres")
  .regex(/[A-Z]/, "Debe contener al menos una mayúscula")
  .regex(/[a-z]/, "Debe contener al menos una minúscula")
  .regex(/\d/, "Debe contener al menos un número")
  .regex(/[!@#$%^&*]/, "Debe contener al menos un carácter especial");

// ============================================================================
// TURNO — CREACIÓN (Desde formulario del paciente)
// ============================================================================

export const crearTurnoSchema = z.object({
  // Documento
  tipo_documento: z.enum(["CC", "TI", "CE", "PA", "RC"], {
    errorMap: () => ({ message: "Tipo de documento inválido" }),
  }),
  numero_documento: numeroDocumentoSchema,

  // Datos personales
  nombre_completo: z
    .string()
    .min(3, "Nombre muy corto")
    .max(100, "Nombre muy largo")
    .regex(/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/, "El nombre contiene caracteres inválidos")
    .transform((val) => val.trim()),
  fecha_nacimiento: fechaNacimientoSchema,

  // Servicio
  tipo_servicio: z
    .string()
    .min(1, "Debe seleccionar un tipo de servicio")
    .max(50, "Tipo de servicio muy largo"),

  // Cita
  tiene_cita: z.boolean(),
  numero_cita: z
    .string()
    .max(30, "Número de cita muy largo")
    .optional()
    .refine(
      (val, ctx) => {
        // Si tiene_cita es true, numero_cita es obligatorio
        const { tiene_cita } = ctx.parent as { tiene_cita: boolean };
        if (tiene_cita && !val) {
          return false;
        }
        return true;
      },
      "Número de cita es obligatorio si seleccionó que tiene cita"
    ),

  // Prioridad
  es_prioritario: z.boolean(),
  tipo_prioridad: z
    .enum(["ADULTO_MAYOR", "MATERNA", "DISCAPACIDAD", "NINGUNO"])
    .default("NINGUNO"),

  // Consentimiento (crítico para HABEAS DATA)
  consentimiento: z
    .boolean()
    .refine(
      (val) => val === true,
      "Debe aceptar el tratamiento de datos personales"
    ),
});

export type CrearTurnoInput = z.infer<typeof crearTurnoSchema>;

// ============================================================================
// TURNO — CAMBIO DE ESTADO (Desde dashboard de admisiones/consultorio)
// ============================================================================

export const cambiarEstadoTurnoSchema = z.object({
  nuevo_estado: z.enum(Object.values(EstadoTurno) as [string, ...string[]], {
    errorMap: () => ({ message: "Estado de turno inválido" }),
  }),
  observacion: z.string().max(500).optional(),
  modulo_id: z.string().cuid().optional(),
  consultorio_id: z.string().cuid().optional(),
  razon_devolucion: z.string().max(300).optional(),
});

export type CambiarEstadoTurnoInput = z.infer<
  typeof cambiarEstadoTurnoSchema
>;

// ============================================================================
// TURNO — DERIVACIÓN A CONSULTORIO
// ============================================================================

export const derivarTurnoSchema = z.object({
  consultorio_id: z.string().cuid("ID de consultorio inválido"),
  observacion: z.string().max(500).optional(),
});

export type DerivarTurnoInput = z.infer<typeof derivarTurnoSchema>;

// ============================================================================
// TURNO — REASIGNACIÓN A OTRO MÓDULO
// ============================================================================

export const reasignarTurnoSchema = z.object({
  modulo_id: z.string().cuid("ID de módulo inválido"),
  observacion: z.string().max(500).optional(),
});

export type ReasignarTurnoInput = z.infer<typeof reasignarTurnoSchema>;

// ============================================================================
// TURNO — DEVOLUCIÓN A ADMISIONES
// ============================================================================

export const devolverTurnoSchema = z.object({
  razon_devolucion: z
    .string()
    .min(10, "La razón debe ser descriptiva")
    .max(300, "La razón es muy larga"),
  observacion: z.string().max(500).optional(),
});

export type DevolverTurnoInput = z.infer<typeof devolverTurnoSchema>;

// ============================================================================
// AUTENTICACIÓN
// ============================================================================

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Contraseña requerida"),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, "Refresh token requerido"),
});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

// ============================================================================
// USUARIO — CREACIÓN (Solo admin/superadmin)
// ============================================================================

export const crearUsuarioSchema = z.object({
  nombre: z
    .string()
    .min(2, "Nombre muy corto")
    .max(100, "Nombre muy largo"),
  apellido: z
    .string()
    .min(2, "Apellido muy corto")
    .max(100, "Apellido muy largo")
    .optional(),
  email: emailSchema,
  password: passwordSchema,
  rol: z.enum(["PACIENTE", "ADMISIONES", "CONSULTORIO", "COORDINADOR_SEDE"]),
  telefono: z.string().max(20).optional(),
});

export type CrearUsuarioInput = z.infer<typeof crearUsuarioSchema>;

// ============================================================================
// USUARIO — ACTUALIZACIÓN
// ============================================================================

export const actualizarUsuarioSchema = z.object({
  nombre: z.string().min(2).max(100).optional(),
  apellido: z.string().min(2).max(100).optional(),
  email: emailSchema.optional(),
  telefono: z.string().max(20).optional(),
});

export type ActualizarUsuarioInput = z.infer<
  typeof actualizarUsuarioSchema
>;

// ============================================================================
// USUARIO — CAMBIO DE CONTRASEÑA
// ============================================================================

export const cambiarPasswordSchema = z
  .object({
    password_actual: z.string().min(1, "Contraseña actual requerida"),
    password_nueva: passwordSchema,
    password_confirma: z.string(),
  })
  .refine(
    (data) => data.password_nueva === data.password_confirma,
    {
      message: "Las contraseñas no coinciden",
      path: ["password_confirma"],
    }
  );

export type CambiarPasswordInput = z.infer<typeof cambiarPasswordSchema>;

// ============================================================================
// MÓDULO — CAMBIO DE ESTADO
// ============================================================================

export const cambiarEstadoModuloSchema = z.object({
  nuevo_estado: z.enum(["ACTIVO", "PAUSADO", "CERRADO"]),
  observacion: z.string().max(300).optional(),
});

export type CambiarEstadoModuloInput = z.infer<
  typeof cambiarEstadoModuloSchema
>;

// ============================================================================
// CONSULTORIO — CAMBIO DE ESTADO
// ============================================================================

export const cambiarEstadoConsultorioSchema = z.object({
  nuevo_estado: z.enum(["ACTIVO", "PAUSADO", "CERRADO"]),
});

export type CambiarEstadoConsultorioInput = z.infer<
  typeof cambiarEstadoConsultorioSchema
>;

// ============================================================================
// CONFIGURACIÓN DE SEDE
// ============================================================================

export const actualizarConfiguracionSedeSchema = z.object({
  clave: z
    .string()
    .regex(
      /^[a-z_]+$/,
      "Clave debe contener solo minúsculas y guiones bajos"
    ),
  valor: z.string().max(1000),
  tipo: z.enum(["STRING", "INTEGER", "BOOLEAN", "JSON"]).optional(),
});

export type ActualizarConfiguracionSedeInput = z.infer<
  typeof actualizarConfiguracionSedeSchema
>;

// ============================================================================
// CONSULTAS Y FILTROS
// ============================================================================

export const filtrosTurnoSchema = z.object({
  estado: z.enum(Object.values(EstadoTurno) as [string, ...string[]]).optional(),
  tipo_cola: z.enum(["ADMISIONES", "CONSULTORIO_DIRECTO"]).optional(),
  es_prioritario: z.boolean().optional(),
  pagina: z.number().int().min(1).default(1),
  por_pagina: z.number().int().min(1).max(100).default(20),
  ordenar_por: z.enum(["creado_en", "codigo_turno"]).default("creado_en"),
  orden: z.enum(["asc", "desc"]).default("asc"),
});

export type FiltrosTurnoInput = z.infer<typeof filtrosTurnoSchema>;

// ============================================================================
// PANTALLA TV — SESIÓN
// ============================================================================

export const crearSesionTVSchema = z.object({
  sede_id: z.string().cuid("ID de sede inválido"),
});

export type CrearSesionTVInput = z.infer<typeof crearSesionTVSchema>;

// ============================================================================
// AUDITORÍA
// ============================================================================

export const filtrosAuditLogSchema = z.object({
  accion: z.string().optional(),
  entidad: z.string().optional(),
  usuario_id: z.string().cuid().optional(),
  fecha_desde: z.coerce.date().optional(),
  fecha_hasta: z.coerce.date().optional(),
  pagina: z.number().int().min(1).default(1),
  por_pagina: z.number().int().min(1).max(100).default(50),
});

export type FiltrosAuditLogInput = z.infer<typeof filtrosAuditLogSchema>;

// ============================================================================
// VALIDACIONES PERSONALIZADAS
// ============================================================================

/**
 * Validar que un cambio de estado de turno sea válido
 * según la máquina de estados definida
 */
export function validarTransicionEstado(
  estadoActual: EstadoTurno,
  estadoNuevo: EstadoTurno
): boolean {
  const transicionesValidas: Record<EstadoTurno, EstadoTurno[]> = {
    EN_ESPERA: ["LLAMADO", "CANCELADO"],
    LLAMADO: ["LLEGO_MODULO", "NO_SHOW"],
    LLEGO_MODULO: ["EN_ADMISIONES", "CANCELADO"],
    EN_ADMISIONES: ["REGISTRADO", "CANCELADO"],
    REGISTRADO: ["DERIVADO_CONSULTORIO", "CANCELADO"],
    DERIVADO_CONSULTORIO: ["LLAMADO_CONSULTORIO"],
    LLAMADO_CONSULTORIO: ["LLEGO_CONSULTORIO", "NO_SHOW"],
    LLEGO_CONSULTORIO: ["EN_CONSULTA", "CANCELADO"],
    EN_CONSULTA: ["COMPLETADO", "DEVUELTO_ADMISIONES"],
    COMPLETADO: [],
    DEVUELTO_ADMISIONES: ["LLAMADO"],
    CANCELADO: [],
    NO_SHOW: [],
  };

  return (transicionesValidas[estadoActual] || []).includes(estadoNuevo);
}

// ============================================================================
// HELPER PARA PARSEAR Y VALIDAR
// ============================================================================

/**
 * Parsear y validar un objeto contra un schema Zod
 * Lanza DomainError si hay problemas de validación
 */
export function validarSchema<T>(
  schema: z.ZodSchema,
  data: unknown,
  contexto: string = "validación"
): T {
  try {
    return schema.parse(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const campos = error.errors.map((err) => ({
        campo: err.path.join("."),
        mensaje: err.message,
      }));
      const mensaje = `Error en ${contexto}: ${campos
        .map((c) => `${c.campo} - ${c.mensaje}`)
        .join("; ")}`;
      throw new Error(mensaje);
    }
    throw error;
  }
}
