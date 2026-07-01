-- CreateEnum
CREATE TYPE "EstadoTurno" AS ENUM ('EN_ESPERA', 'LLAMADO', 'LLEGO_MODULO', 'EN_ADMISIONES', 'REGISTRADO', 'DERIVADO_CONSULTORIO', 'LLAMADO_CONSULTORIO', 'LLEGO_CONSULTORIO', 'EN_CONSULTA', 'COMPLETADO', 'DEVUELTO_ADMISIONES', 'CANCELADO', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "TipoDocumento" AS ENUM ('CC', 'TI', 'CE', 'PA', 'RC');

-- CreateEnum
CREATE TYPE "TipoPrioridad" AS ENUM ('ADULTO_MAYOR', 'MATERNA', 'DISCAPACIDAD', 'NINGUNO');

-- CreateEnum
CREATE TYPE "TipoColaTurno" AS ENUM ('ADMISIONES', 'CONSULTORIO_DIRECTO');

-- CreateEnum
CREATE TYPE "EstadoModulo" AS ENUM ('ACTIVO', 'PAUSADO', 'CERRADO');

-- CreateEnum
CREATE TYPE "RolUsuario" AS ENUM ('PACIENTE', 'ADMISIONES', 'CONSULTORIO', 'COORDINADOR_SEDE', 'SUPERADMIN');

-- CreateEnum
CREATE TYPE "EstadoUsuario" AS ENUM ('ACTIVO', 'INACTIVO', 'SUSPENDIDO');

-- CreateEnum
CREATE TYPE "TipoEventoTurno" AS ENUM ('TURNO_CREADO', 'TURNO_LLAMADO', 'TURNO_LLEGADA', 'TURNO_EN_ATENCION', 'TURNO_REGISTRADO', 'TURNO_DERIVADO', 'TURNO_DEVUELTO', 'TURNO_COMPLETADO', 'TURNO_CANCELADO', 'TURNO_NO_SHOW', 'TURNO_REASIGNADO');

-- CreateEnum
CREATE TYPE "FuenteEventoTurno" AS ENUM ('SISTEMA', 'ADMISIONES', 'CONSULTORIO', 'PACIENTE', 'API_EXTERNA');

-- CreateTable
CREATE TABLE "Sede" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "direccion" TEXT,
    "ciudad" TEXT,
    "departamento" TEXT,
    "codigoPostal" TEXT,
    "telefono" TEXT,
    "email" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sede_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Usuario" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "estado" "EstadoUsuario" NOT NULL DEFAULT 'ACTIVO',
    "telefono" TEXT,
    "apellido" TEXT,
    "ultimoLogin" TIMESTAMP(3),
    "loginIntentos" INTEGER NOT NULL DEFAULT 0,
    "bloqueado" BOOLEAN NOT NULL DEFAULT false,
    "bloqueado_hasta" TIMESTAMP(3),
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsuarioSedeRol" (
    "id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "sede_id" TEXT NOT NULL,
    "rol_id" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "asignado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UsuarioSedeRol_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rol" (
    "id" TEXT NOT NULL,
    "nombre" "RolUsuario" NOT NULL,
    "descripcion" TEXT,
    "permisos" JSONB NOT NULL DEFAULT '{}',
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rol_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModuloAdmision" (
    "id" TEXT NOT NULL,
    "sede_id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "usuario_id" TEXT,
    "estado" "EstadoModulo" NOT NULL DEFAULT 'ACTIVO',
    "pausado_desde" TIMESTAMP(3),
    "turno_actual_id" TEXT,
    "turno_actual_inicio" TIMESTAMP(3),
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModuloAdmision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consultorio" (
    "id" TEXT NOT NULL,
    "sede_id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "especialidad" TEXT,
    "profesional" TEXT,
    "usuario_id" TEXT,
    "acepta_directo" BOOLEAN NOT NULL DEFAULT false,
    "estado" "EstadoModulo" NOT NULL DEFAULT 'ACTIVO',
    "pausado_desde" TIMESTAMP(3),
    "turno_actual_id" TEXT,
    "turno_actual_inicio" TIMESTAMP(3),
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Consultorio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Paciente" (
    "id" TEXT NOT NULL,
    "tipo_documento" "TipoDocumento" NOT NULL,
    "numero_documento" TEXT NOT NULL,
    "nombre_completo" TEXT NOT NULL,
    "fecha_nacimiento" TIMESTAMP(3) NOT NULL,
    "es_prioritario" BOOLEAN NOT NULL DEFAULT false,
    "tipo_prioridad" "TipoPrioridad" NOT NULL DEFAULT 'NINGUNO',
    "consentimiento" BOOLEAN NOT NULL DEFAULT false,
    "consentimiento_ts" TIMESTAMP(3),
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Paciente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Turno" (
    "id" TEXT NOT NULL,
    "sede_id" TEXT NOT NULL,
    "paciente_id" TEXT NOT NULL,
    "codigo_turno" TEXT NOT NULL,
    "tipo_cola" "TipoColaTurno" NOT NULL,
    "tipo_servicio" TEXT NOT NULL,
    "tiene_cita" BOOLEAN NOT NULL DEFAULT false,
    "numero_cita" TEXT,
    "estado" "EstadoTurno" NOT NULL DEFAULT 'EN_ESPERA',
    "es_prioritario" BOOLEAN NOT NULL DEFAULT false,
    "tipo_prioridad" "TipoPrioridad" NOT NULL DEFAULT 'NINGUNO',
    "modulo_id" TEXT,
    "consultorio_id" TEXT,
    "fecha_turno" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tiempo_estimado" INTEGER,
    "tiempo_inicio_llamado" TIMESTAMP(3),
    "tiempo_llegada" TIMESTAMP(3),
    "tiempo_inicio_atencion" TIMESTAMP(3),
    "tiempo_fin_atencion" TIMESTAMP(3),
    "observaciones" TEXT,
    "razon_devolucion" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Turno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventoTurno" (
    "id" TEXT NOT NULL,
    "turno_id" TEXT NOT NULL,
    "estado_anterior" "EstadoTurno",
    "estado_nuevo" "EstadoTurno" NOT NULL,
    "tipo_evento" "TipoEventoTurno" NOT NULL,
    "fuente" "FuenteEventoTurno" NOT NULL,
    "usuario_id" TEXT,
    "observacion" TEXT,
    "datos_adicionales" JSONB,
    "ip_origen" TEXT,
    "user_agent" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventoTurno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConfiguracionSede" (
    "id" TEXT NOT NULL,
    "sede_id" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'STRING',
    "descripcion" TEXT,
    "actualizado_por" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConfiguracionSede_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SesionTV" (
    "id" TEXT NOT NULL,
    "sede_id" TEXT NOT NULL,
    "token" VARCHAR(64) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expira_en" TIMESTAMP(3),
    "ultimo_ping" TIMESTAMP(3),
    "user_agent" TEXT,

    CONSTRAINT "SesionTV_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "sede_id" TEXT,
    "accion" TEXT NOT NULL,
    "entidad" TEXT NOT NULL,
    "entidad_id" TEXT NOT NULL,
    "datos_antes" JSONB,
    "datos_despues" JSONB,
    "ip_origen" VARCHAR(45),
    "user_agent" TEXT,
    "metodo_http" TEXT,
    "endpoint_api" TEXT,
    "status_respuesta" INTEGER,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Sede_nombre_key" ON "Sede"("nombre");

-- CreateIndex
CREATE INDEX "Sede_activo_idx" ON "Sede"("activo");

-- CreateIndex
CREATE INDEX "Sede_nombre_idx" ON "Sede"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_email_key" ON "Usuario"("email");

-- CreateIndex
CREATE INDEX "Usuario_email_idx" ON "Usuario"("email");

-- CreateIndex
CREATE INDEX "Usuario_estado_idx" ON "Usuario"("estado");

-- CreateIndex
CREATE INDEX "Usuario_bloqueado_idx" ON "Usuario"("bloqueado");

-- CreateIndex
CREATE INDEX "UsuarioSedeRol_usuario_id_idx" ON "UsuarioSedeRol"("usuario_id");

-- CreateIndex
CREATE INDEX "UsuarioSedeRol_sede_id_idx" ON "UsuarioSedeRol"("sede_id");

-- CreateIndex
CREATE INDEX "UsuarioSedeRol_rol_id_idx" ON "UsuarioSedeRol"("rol_id");

-- CreateIndex
CREATE INDEX "UsuarioSedeRol_activo_idx" ON "UsuarioSedeRol"("activo");

-- CreateIndex
CREATE UNIQUE INDEX "UsuarioSedeRol_usuario_id_sede_id_rol_id_key" ON "UsuarioSedeRol"("usuario_id", "sede_id", "rol_id");

-- CreateIndex
CREATE UNIQUE INDEX "Rol_nombre_key" ON "Rol"("nombre");

-- CreateIndex
CREATE INDEX "ModuloAdmision_sede_id_idx" ON "ModuloAdmision"("sede_id");

-- CreateIndex
CREATE INDEX "ModuloAdmision_estado_idx" ON "ModuloAdmision"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "ModuloAdmision_sede_id_numero_key" ON "ModuloAdmision"("sede_id", "numero");

-- CreateIndex
CREATE INDEX "Consultorio_sede_id_idx" ON "Consultorio"("sede_id");

-- CreateIndex
CREATE INDEX "Consultorio_estado_idx" ON "Consultorio"("estado");

-- CreateIndex
CREATE INDEX "Consultorio_especialidad_idx" ON "Consultorio"("especialidad");

-- CreateIndex
CREATE UNIQUE INDEX "Consultorio_sede_id_codigo_key" ON "Consultorio"("sede_id", "codigo");

-- CreateIndex
CREATE INDEX "Paciente_numero_documento_idx" ON "Paciente"("numero_documento");

-- CreateIndex
CREATE UNIQUE INDEX "Paciente_tipo_documento_numero_documento_key" ON "Paciente"("tipo_documento", "numero_documento");

-- CreateIndex
CREATE INDEX "Turno_sede_id_fecha_turno_idx" ON "Turno"("sede_id", "fecha_turno");

-- CreateIndex
CREATE INDEX "Turno_sede_id_idx" ON "Turno"("sede_id");

-- CreateIndex
CREATE INDEX "Turno_paciente_id_idx" ON "Turno"("paciente_id");

-- CreateIndex
CREATE INDEX "Turno_estado_idx" ON "Turno"("estado");

-- CreateIndex
CREATE INDEX "Turno_fecha_turno_idx" ON "Turno"("fecha_turno");

-- CreateIndex
CREATE INDEX "Turno_es_prioritario_idx" ON "Turno"("es_prioritario");

-- CreateIndex
CREATE INDEX "Turno_modulo_id_idx" ON "Turno"("modulo_id");

-- CreateIndex
CREATE INDEX "Turno_consultorio_id_idx" ON "Turno"("consultorio_id");

-- CreateIndex
CREATE INDEX "EventoTurno_turno_id_idx" ON "EventoTurno"("turno_id");

-- CreateIndex
CREATE INDEX "EventoTurno_timestamp_idx" ON "EventoTurno"("timestamp");

-- CreateIndex
CREATE INDEX "EventoTurno_estado_nuevo_idx" ON "EventoTurno"("estado_nuevo");

-- CreateIndex
CREATE INDEX "EventoTurno_usuario_id_idx" ON "EventoTurno"("usuario_id");

-- CreateIndex
CREATE INDEX "ConfiguracionSede_sede_id_idx" ON "ConfiguracionSede"("sede_id");

-- CreateIndex
CREATE UNIQUE INDEX "ConfiguracionSede_sede_id_clave_key" ON "ConfiguracionSede"("sede_id", "clave");

-- CreateIndex
CREATE UNIQUE INDEX "SesionTV_token_key" ON "SesionTV"("token");

-- CreateIndex
CREATE INDEX "SesionTV_sede_id_idx" ON "SesionTV"("sede_id");

-- CreateIndex
CREATE INDEX "SesionTV_token_idx" ON "SesionTV"("token");

-- CreateIndex
CREATE INDEX "SesionTV_activo_idx" ON "SesionTV"("activo");

-- CreateIndex
CREATE INDEX "AuditLog_usuario_id_idx" ON "AuditLog"("usuario_id");

-- CreateIndex
CREATE INDEX "AuditLog_sede_id_idx" ON "AuditLog"("sede_id");

-- CreateIndex
CREATE INDEX "AuditLog_timestamp_idx" ON "AuditLog"("timestamp");

-- CreateIndex
CREATE INDEX "AuditLog_accion_idx" ON "AuditLog"("accion");

-- CreateIndex
CREATE INDEX "AuditLog_entidad_idx" ON "AuditLog"("entidad");

-- AddForeignKey
ALTER TABLE "UsuarioSedeRol" ADD CONSTRAINT "UsuarioSedeRol_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsuarioSedeRol" ADD CONSTRAINT "UsuarioSedeRol_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "Sede"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsuarioSedeRol" ADD CONSTRAINT "UsuarioSedeRol_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "Rol"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuloAdmision" ADD CONSTRAINT "ModuloAdmision_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "Sede"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuloAdmision" ADD CONSTRAINT "ModuloAdmision_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuloAdmision" ADD CONSTRAINT "ModuloAdmision_turno_actual_id_fkey" FOREIGN KEY ("turno_actual_id") REFERENCES "Turno"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consultorio" ADD CONSTRAINT "Consultorio_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "Sede"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consultorio" ADD CONSTRAINT "Consultorio_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consultorio" ADD CONSTRAINT "Consultorio_turno_actual_id_fkey" FOREIGN KEY ("turno_actual_id") REFERENCES "Turno"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "Sede"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "Paciente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_modulo_id_fkey" FOREIGN KEY ("modulo_id") REFERENCES "ModuloAdmision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_consultorio_id_fkey" FOREIGN KEY ("consultorio_id") REFERENCES "Consultorio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoTurno" ADD CONSTRAINT "EventoTurno_turno_id_fkey" FOREIGN KEY ("turno_id") REFERENCES "Turno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoTurno" ADD CONSTRAINT "EventoTurno_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConfiguracionSede" ADD CONSTRAINT "ConfiguracionSede_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "Sede"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConfiguracionSede" ADD CONSTRAINT "ConfiguracionSede_actualizado_por_fkey" FOREIGN KEY ("actualizado_por") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SesionTV" ADD CONSTRAINT "SesionTV_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "Sede"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "Sede"("id") ON DELETE SET NULL ON UPDATE CASCADE;
