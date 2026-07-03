// prisma/seed.ts — Seed mínimo: solo roles, sede y usuarios iniciales

import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

async function main() {
  console.log("🌱 Iniciando seed...\n");

  // ── 1. Sede ──────────────────────────────────────────────────────────────
  console.log("📍 Creando sede...");
  const sede = await prisma.sede.upsert({
    where: { nombre: "Clínica Piedecuesta" },
    update: {},
    create: {
      nombre: "Clínica Piedecuesta",
      direccion: "",
      ciudad: "",
      departamento: "",
      activo: true,
    },
  });
  console.log(`  ✓ Sede: ${sede.nombre} (${sede.id})\n`);

  // ── 2. Roles ─────────────────────────────────────────────────────────────
  console.log("🔐 Creando roles...");
  const rolesDefs = [
    {
      nombre: "PACIENTE",
      descripcion: "Paciente — genera turnos vía formulario",
      permisos: { "turno:crear": true, "turno:ver_estado": true },
    },
    {
      nombre: "ADMISIONES",
      descripcion: "Personal de admisiones — gestiona cola",
      permisos: {
        "turno:llamar": true,
        "turno:registrar": true,
        "turno:derivar": true,
        "turno:reasignar": true,
        "modulo:pausar": true,
        "turno:ver_cola": true,
      },
    },
    {
      nombre: "CONSULTORIO",
      descripcion: "Médico / Consultorio — atiende pacientes",
      permisos: {
        "turno:llamar": true,
        "turno:completar": true,
        "turno:devolver": true,
        "turno:derivar": true,
        "turno:ver_propios": true,
      },
    },
    {
      nombre: "COORDINADOR_SEDE",
      descripcion: "Coordinador de sede — configuración y reportes",
      permisos: {
        "sede:configurar": true,
        "usuario:gestionar": true,
        "modulo:configurar": true,
        "consultorio:configurar": true,
        "turno:anular": true,
        "reporte:ver": true,
        "auditlog:ver": true,
      },
    },
    {
      nombre: "SUPERADMIN",
      descripcion: "Super administrador — acceso total",
      permisos: { "*": true },
    },
  ];

  const rolesCreados: Record<string, string> = {};
  for (const rol of rolesDefs) {
    const r = await prisma.rol.upsert({
      where: { nombre: rol.nombre as any },
      update: { permisos: rol.permisos },
      create: { nombre: rol.nombre as any, descripcion: rol.descripcion, permisos: rol.permisos },
    });
    rolesCreados[rol.nombre] = r.id;
    console.log(`  ✓ ${rol.nombre}`);
  }
  console.log();

  // ── 3. Usuarios iniciales ─────────────────────────────────────────────────
  console.log("👤 Creando usuarios iniciales...");

  const usuariosInit = [
    {
      nombre: "Admin",
      apellido: "Sistema",
      email: "admin@fila-digital.local",
      password: "Admin123!@#",
      rol: "SUPERADMIN",
    },
    {
      nombre: "Coordinador",
      apellido: "Sede",
      email: "coordinador@sede.local",
      password: "Admin123!@#",
      rol: "COORDINADOR_SEDE",
    },
  ];

  for (const u of usuariosInit) {
    const hash = await hashPassword(u.password);
    const usuario = await prisma.usuario.upsert({
      where: { email: u.email },
      update: {},
      create: { nombre: u.nombre, apellido: u.apellido, email: u.email, passwordHash: hash, estado: "ACTIVO" },
    });

    await prisma.usuarioSedeRol.upsert({
      where: {
        usuario_id_sede_id_rol_id: {
          usuario_id: usuario.id,
          sede_id: sede.id,
          rol_id: rolesCreados[u.rol],
        },
      },
      update: { activo: true },
      create: { usuario_id: usuario.id, sede_id: sede.id, rol_id: rolesCreados[u.rol], activo: true },
    });
    console.log(`  ✓ ${u.email} → ${u.rol}`);
  }
  console.log();

  // ── 4. Configuraciones de sede ────────────────────────────────────────────
  console.log("⚙️  Creando configuraciones...");
  const configs = [
    { clave: "horario_apertura", valor: "00:00", tipo: "STRING" },
    { clave: "horario_cierre",   valor: "23:59", tipo: "STRING" },
    { clave: "limite_turnos_diarios", valor: "200", tipo: "INTEGER" },
    { clave: "timeout_no_show",  valor: "5",     tipo: "INTEGER" },
    { clave: "prefijo_admisiones", valor: "A",   tipo: "STRING" },
    { clave: "prefijo_consultorio", valor: "C",  tipo: "STRING" },
    { clave: "prefijo_prioritario", valor: "P",  tipo: "STRING" },
    { clave: "dias_atencion", valor: '["lunes","martes","miercoles","jueves","viernes","sabado","domingo"]', tipo: "JSON" },
    { clave: "qr_dinamico",  valor: "true", tipo: "BOOLEAN" },
    { clave: "sonido_tv",    valor: "true", tipo: "BOOLEAN" },
  ];

  for (const cfg of configs) {
    await prisma.configuracionSede.upsert({
      where: { sede_id_clave: { sede_id: sede.id, clave: cfg.clave } },
      update: { valor: cfg.valor },
      create: { sede_id: sede.id, clave: cfg.clave, valor: cfg.valor, tipo: cfg.tipo },
    });
    console.log(`  ✓ ${cfg.clave} = ${cfg.valor}`);
  }
  console.log();

  console.log("════════════════════════════════════════");
  console.log("✅ SEED COMPLETADO");
  console.log("════════════════════════════════════════\n");
  console.log("🔐 CREDENCIALES INICIALES:");
  console.log("   Super Admin:  admin@fila-digital.local  |  Admin123!@#");
  console.log("   Coordinador:  coordinador@sede.local    |  Admin123!@#\n");
  console.log("ℹ️  Crea módulos, consultorios y usuarios adicionales desde el panel admin.\n");
}

main()
  .catch((e) => { console.error("❌ Error en seed:", e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
