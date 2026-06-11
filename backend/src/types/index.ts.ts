// backend/src/types/index.ts
// Tipos TypeScript compartidos — fuente de verdad para el dominio

import {
  EstadoTurno,
  TipoDocumento,
  TipoPrioridad,
  TipoColaTurno,
  RolUsuario,
  EstadoModulo,
} from "@prisma/client";

// ============================================================================
// TURNO Y RELACIONADOS
// ============================================================================

export interface TurnoDTO {
  id: string;
  sede_id: string;
  codigo_turno: string;
  paciente: {
    nombre_completo: string;
    tipo_documento: TipoDocumento;
    numero_documento: string;
  };
  tipo_cola: TipoColaTurno;
  tipo_servicio: string;
  estado: EstadoTurno;
  es_prioritario: boolean;
  tipo_prioridad: TipoPrioridad;
  tiempo_estimado: number | null;
  modulo_id: string | null;
  consultorio_id: string | null;
  observaciones: string | null;
  creado_en: Date;
  actualizado_en: Date;
}

export interface CrearTurnoRequest {
  tipo_documento: TipoDocumento;
  numero_documento: string;
  nombre_completo: string;
  fecha_nacimiento: string; // ISO 8601
  tipo_servicio: string;
  tiene_cita: boolean;
  numero_cita?: string;
  es_prioritario: boolean;
  tipo_prioridad?: TipoPrioridad;
  consentimiento: boolean;
}

export interface TurnoEstadoChangeRequest {
  nuevo_estado: EstadoTurno;
  observacion?: string;
  modulo_id?: string;
  consultorio_id?: string;
  razon_devolucion?: string;
}

export interface ColaTurnosResponse {
  total: number;
  en_espera: number;
  llamados: number;
  turnos: TurnoDTO[];
  tiempo_promedio_minutos: number;
}

// ============================================================================
// USUARIO Y AUTENTICACIÓN
// ============================================================================

export interface UsuarioDTO {
  id: string;
  nombre: string;
  apellido?: string;
  email: string;
  estado: "ACTIVO" | "INACTIVO" | "SUSPENDIDO";
  sedeRoles: {
    sede: {
      id: string;
      nombre: string;
    };
    rol: {
      nombre: RolUsuario;
      permisos: Record<string, any>;
    };
  }[];
  creado_en: Date;
  ultimo_login?: Date;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  usuario: UsuarioDTO;
}

export interface JWTPayload {
  sub: string; // usuario ID
  email: string;
  nombre: string;
  sedeId?: string;
  rol?: RolUsuario;
  permisos?: string[];
  iat: number;
  exp: number;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

// ============================================================================
// MÓDULO Y CONSULTORIO
// ============================================================================

export interface ModuloDTO {
  id: string;
  sede_id: string;
  numero: number;
  nombre: string;
  estado: EstadoModulo;
  usuario_id?: string;
  usuario_nombre?: string;
  turno_actual?: {
    codigo_turno: string;
    paciente_nombre: string;
    tiempo_atencion_minutos: number;
  };
  creado_en: Date;
}

export interface ConsultorioDTO {
  id: string;
  sede_id: string;
  codigo: string;
  nombre: string;
  especialidad?: string;
  profesional?: string;
  estado: EstadoModulo;
  usuario_id?: string;
  acepta_directo: boolean;
  turno_actual?: {
    codigo_turno: string;
    paciente_nombre: string;
  };
  creado_en: Date;
}

// ============================================================================
// SEDE Y CONFIGURACIÓN
// ============================================================================

export interface SedeDTO {
  id: string;
  nombre: string;
  direccion?: string;
  ciudad?: string;
  departamento?: string;
  telefono?: string;
  email?: string;
  activo: boolean;
  creado_en: Date;
}

export interface ConfiguracionSedeDTO {
  clave: string;
  valor: string;
  tipo: "STRING" | "INTEGER" | "BOOLEAN" | "JSON";
}

// ============================================================================
// PACIENTE
// ============================================================================

export interface PacienteDTO {
  id: string;
  tipo_documento: TipoDocumento;
  numero_documento: string;
  nombre_completo: string;
  fecha_nacimiento: Date;
  es_prioritario: boolean;
  tipo_prioridad: TipoPrioridad;
  consentimiento: boolean;
  consentimiento_ts?: Date;
}

// ============================================================================
// EVENTOS Y AUDITORÍA
// ============================================================================

export interface EventoTurnoDTO {
  id: string;
  turno_id: string;
  estado_anterior: EstadoTurno | null;
  estado_nuevo: EstadoTurno;
  tipo_evento: string;
  fuente: "SISTEMA" | "ADMISIONES" | "CONSULTORIO" | "PACIENTE";
  usuario_id?: string;
  observacion?: string;
  timestamp: Date;
}

export interface AuditLogDTO {
  id: string;
  usuario_id?: string;
  accion: string;
  entidad: string;
  entidad_id: string;
  ip_origen?: string;
  timestamp: Date;
}

// ============================================================================
// PANTALLA TV
// ============================================================================

export interface SesionTVDTO {
  id: string;
  sede_id: string;
  token: string;
  activo: boolean;
  creado_en: Date;
}

export interface LlamadoTVPayload {
  codigo_turno: string;
  destino: string; // Ej: "MÓDULO 2" o "CONSULTORIO 1"
  nombre_paciente?: string; // Solo iniciales si se incluye
  timestamp: Date;
}

// ============================================================================
// RESPUESTAS ESTÁNDAR
// ============================================================================

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  timestamp: Date;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: any;
  };
  timestamp: Date;
}

// ============================================================================
// CONTEXT DE REQUEST (para middleware)
// ============================================================================

export interface RequestContext {
  usuarioId: string;
  email: string;
  nombre: string;
  sedeId?: string;
  rol?: RolUsuario;
  permisos?: string[];
  ipOrigen?: string;
}

export interface RequestWithContext {
  context?: RequestContext;
}

// ============================================================================
// KPI Y REPORTES
// ============================================================================

export interface KPIDia {
  totalTurnos: number;
  completados: number;
  enEspera: number;
  noShows: number;
  devueltos: number;
  tiempoPromedioMinutos: number;
  tiempoPromedioAdmisiones: number;
  tiempoPromedioConsultorio: number;
  pacientesEnEsperaLarga: number; // > 20 min
}

export interface EstadisticasModulo {
  modulo_numero: number;
  turnos_atendidos: number;
  tiempo_promedio: number;
  ultimo_turno: string;
}

// ============================================================================
// WebSocket EVENTS
// ============================================================================

export type WebSocketEventType =
  | "turno:nuevo"
  | "turno:llamado"
  | "turno:llegada"
  | "turno:estado_cambio"
  | "turno:completado"
  | "modulo:estado"
  | "consultorio:estado"
  | "cola:actualizada"
  | "tv:llamado"
  | "error";

export interface WebSocketEvent<T = any> {
  type: WebSocketEventType;
  sedeId: string;
  data: T;
  timestamp: Date;
  source: "backend" | "admin" | "paciente";
}

// ============================================================================
// ERRORES PERSONALIZADOS
// ============================================================================

export class DomainError extends Error {
  constructor(
    public code: string,
    message: string,
    public statusCode: number = 400,
    public details?: any
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export class ValidationError extends DomainError {
  constructor(message: string, details?: any) {
    super("VALIDATION_ERROR", message, 400, details);
    this.name = "ValidationError";
  }
}

export class NotFoundError extends DomainError {
  constructor(entidad: string, id: string) {
    super(
      "NOT_FOUND",
      `${entidad} con ID ${id} no encontrado`,
      404
    );
    this.name = "NotFoundError";
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message: string = "No autorizado") {
    super("UNAUTHORIZED", message, 401);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends DomainError {
  constructor(message: string = "Acceso denegado") {
    super("FORBIDDEN", message, 403);
    this.name = "ForbiddenError";
  }
}

export class ConflictError extends DomainError {
  constructor(message: string) {
    super("CONFLICT", message, 409);
    this.name = "ConflictError";
  }
}

export class BusinessLogicError extends DomainError {
  constructor(code: string, message: string) {
    super(code, message, 400);
    this.name = "BusinessLogicError";
  }
}

// ============================================================================
// ENUMS Y CONSTANTES
// ============================================================================

export const TIPOS_SERVICIO = [
  "Consulta externa programada",
  "Urgencias ambulatorias",
  "Laboratorio clínico",
  "Imágenes diagnósticas",
  "Salud oral",
  "Medicina general",
  "Especialistas",
  "Trámites administrativos",
  "Afiliaciones",
  "Otros",
] as const;

export const TIEMPO_ESTIMADO_POR_SERVICIO: Record<string, number> = {
  "Laboratorio clínico": 5,
  "Imágenes diagnósticas": 10,
  "Consulta externa programada": 15,
  "Medicina general": 15,
  Especialistas: 20,
  "Trámites administrativos": 10,
  Afiliaciones: 8,
  "Urgencias ambulatorias": 20,
  "Salud oral": 20,
  Otros: 15,
};

export const ESTADOS_TURNO_VISIBLES_PACIENTE: EstadoTurno[] = [
  "EN_ESPERA",
  "LLAMADO",
  "DERIVADO_CONSULTORIO",
  "LLAMADO_CONSULTORIO",
  "COMPLETADO",
  "CANCELADO",
  "NO_SHOW",
];

export const TRANSICIONES_ESTADO_VALIDAS: Record<EstadoTurno, EstadoTurno[]> = {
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

// ============================================================================
// TIPOS ÚTILES PARA DESARROLLO
// ============================================================================

export type Nullable<T> = T | null;
export type Optional<T> = T | undefined;
export type Maybe<T> = T | null | undefined;

export interface Paginated<T> {
  data: T[];
  total: number;
  pagina: number;
  por_pagina: number;
  total_paginas: number;
}

export interface PaginationParams {
  pagina?: number;
  por_pagina?: number;
  ordenar_por?: string;
  orden?: "asc" | "desc";
}
