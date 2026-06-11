// prisma/seed.ts
// Seeds — Datos iniciales para desarrollo y testing
//
// Uso:
// npx ts-node prisma/seed.ts
// o desde package.json:
// "prisma": { "seed": "ts-node prisma/seed.ts" }

import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

// ============================================================================
// UTILIDADES
// ============================================================================

async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

function generateSecureToken(length: number = 64): string {
  return require("crypto").randomBytes(length / 2).toString("hex");
}

// ============================================================================
// SEED PRINCIPAL
// ============================================================================

async function main() {
  console.log("🌱 Iniciando seed de datos...\n");

  try {
    // ========================================================================
    // 1. CREAR SEDE PILOTO
    // ========================================================================
    console.log("📍 Creando sede piloto...");
    const sede = await prisma.sede.upsert({
      where: { nombre: "Clínica Famisanar — Sede Piloto" },
      update: {},
      create: {
        nombre: "Clínica Famisanar — Sede Piloto",
        direccion: "Calle 123 # 45-67",
        ciudad: "Bucaramanga",
        departamento: "Santander",
        codigoPostal: "680001",
        telefono: "+57 7 6123456",
        email: "sede-piloto@famisanar.co",
        activo: true,
      },
    });
    console.log(`✓ Sede creada: ${sede.id}\n`);

    // ========================================================================
    // 2. CREAR ROLES DEL SISTEMA
    // ========================================================================
    console.log("🔐 Creando roles del sistema...");

    const roles = [
      {
        nombre: "PACIENTE",
        descripcion: "Rol de paciente — puede generar turnos vía QR",
        permisos: {
          "turno:crear": true,
          "turno:cancelar_propio": true,
          "turno:ver_estado": true,
        },
      },
      {
        nombre: "ADMISIONES",
        descripcion: "Personal de admisiones — gestiona cola de admisiones",
        permisos: {
          "turno:llamar": true,
          "turno:registrar": true,
          "turno:derivar": true,
          "turno:reasignar": true,
          "modulo:pausar": true,
          "modulo:reactivar": true,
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
        descripcion: "Super administrador — acceso total al sistema",
        permisos: {
          "*": true,
        },
      },
    ];

    const rolesCreados: Record<string, string> = {};
    for (const rol of roles) {
      const r = await prisma.rol.upsert({
        where: { nombre: rol.nombre as any },
        update: { permisos: rol.permisos },
        create: {
          nombre: rol.nombre as any,
          descripcion: rol.descripcion,
          permisos: rol.permisos,
        },
      });
      rolesCreados[rol.nombre] = r.id;
      console.log(`  ✓ Rol creado: ${rol.nombre}`);
    }
    console.log();

    // ========================================================================
    // 3. CREAR USUARIOS DE PRUEBA
    // ========================================================================
    console.log("👤 Creando usuarios de prueba...");

    const usuarios = [
      {
        nombre: "Admin",
        apellido: "Sistema",
        email: "admin@fila-digital.local",
        password: "Admin123!@#",
        rol: "SUPERADMIN",
      },
      {
        nombre: "Javier",
        apellido: "López",
        email: "j.lopez@admisiones.local",
        password: "Admin123!@#",
        rol: "ADMISIONES",
      },
      {
        nombre: "María",
        apellido: "Torres",
        email: "m.torres@admisiones.local",
        password: "Admin123!@#",
        rol: "ADMISIONES",
      },
      {
        nombre: "Carlos",
        apellido: "Gómez",
        email: "c.gomez@consultorio.local",
        password: "Admin123!@#",
        rol: "CONSULTORIO",
      },
      {
        nombre: "Dr. Pérez",
        apellido: "Médico",
        email: "dr.perez@consultorio.local",
        password: "Admin123!@#",
        rol: "CONSULTORIO",
      },
      {
        nombre: "Dra. Vargas",
        apellido: "Médica",
        email: "dra.vargas@consultorio.local",
        password: "Admin123!@#",
        rol: "CONSULTORIO",
      },
      {
        nombre: "Coordinador",
        apellido: "Sede",
        email: "coordinador@sede.local",
        password: "Admin123!@#",
        rol: "COORDINADOR_SEDE",
      },
    ];

    const usuariosCreados: Record<string, string> = {};
    for (const usuario of usuarios) {
      const passwordHash = await hashPassword(usuario.password);
      const u = await prisma.usuario.upsert({
        where: { email: usuario.email },
        update: {},
        create: {
          nombre: usuario.nombre,
          apellido: usuario.apellido,
          email: usuario.email,
          passwordHash: passwordHash,
          estado: "ACTIVO",
        },
      });
      usuariosCreados[usuario.email] = u.id;
      console.log(`  ✓ Usuario creado: ${usuario.email} (${usuario.rol})`);
    }
    console.log();

    // ========================================================================
    // 4. ASIGNAR USUARIOS A ROLES POR SEDE
    // ========================================================================
    console.log("🔗 Asignando usuarios a roles en la sede...");

    const asignaciones = [
      { email: "admin@fila-digital.local", rol: "SUPERADMIN" },
      { email: "j.lopez@admisiones.local", rol: "ADMISIONES" },
      { email: "m.torres@admisiones.local", rol: "ADMISIONES" },
      { email: "c.gomez@consultorio.local", rol: "CONSULTORIO" },
      { email: "dr.perez@consultorio.local", rol: "CONSULTORIO" },
      { email: "dra.vargas@consultorio.local", rol: "CONSULTORIO" },
      { email: "coordinador@sede.local", rol: "COORDINADOR_SEDE" },
    ];

    for (const asignacion of asignaciones) {
      const usuarioId = usuariosCreados[asignacion.email];
      const rolId = rolesCreados[asignacion.rol];

      await prisma.usuarioSedeRol.upsert({
        where: {
          usuario_id_sede_id_rol_id: {
            usuario_id: usuarioId,
            sede_id: sede.id,
            rol_id: rolId,
          },
        },
        update: { activo: true },
        create: {
          usuario_id: usuarioId,
          sede_id: sede.id,
          rol_id: rolId,
          activo: true,
        },
      });
      console.log(`  ✓ ${asignacion.email} → ${asignacion.rol}`);
    }
    console.log();

    // ========================================================================
    // 5. CREAR MÓDULOS DE ADMISIÓN
    // ========================================================================
    console.log("🏪 Creando módulos de admisión...");

    const modulos = [
      { numero: 1, nombre: "Módulo 1" },
      { numero: 2, nombre: "Módulo 2" },
      { numero: 3, nombre: "Módulo 3" },
    ];

    const modulosCreados: Record<number, string> = {};
    for (const modulo of modulos) {
      const m = await prisma.moduloAdmision.upsert({
        where: {
          sede_id_numero: {
            sede_id: sede.id,
            numero: modulo.numero,
          },
        },
        update: {},
        create: {
          sede_id: sede.id,
          numero: modulo.numero,
          nombre: modulo.nombre,
          estado: "ACTIVO",
        },
      });
      modulosCreados[modulo.numero] = m.id;
      console.log(`  ✓ ${modulo.nombre} creado`);
    }
    console.log();

    // ========================================================================
    // 6. CREAR CONSULTORIOS
    // ========================================================================
    console.log("🏥 Creando consultorios...");

    const consultorios = [
      {
        codigo: "C01",
        nombre: "Consultorio 1",
        especialidad: "Medicina General",
        profesional: "Dr. Pérez",
        acepta_directo: false,
      },
      {
        codigo: "C02",
        nombre: "Consultorio 2",
        especialidad: "Medicina General",
        profesional: "Dra. Vargas",
        acepta_directo: false,
      },
      {
        codigo: "C03",
        nombre: "Consultorio 3",
        especialidad: "Laboratorio Clínico",
        profesional: "Aux. Ruíz",
        acepta_directo: true,
      },
      {
        codigo: "C04",
        nombre: "Consultorio 4",
        especialidad: "Imágenes Diagnósticas",
        profesional: "Tecnólogo García",
        acepta_directo: true,
      },
    ];

    const consultoriosCreados: Record<string, string> = {};
    for (const consultorio of consultorios) {
      const c = await prisma.consultorio.upsert({
        where: {
          sede_id_codigo: {
            sede_id: sede.id,
            codigo: consultorio.codigo,
          },
        },
        update: {},
        create: {
          sede_id: sede.id,
          codigo: consultorio.codigo,
          nombre: consultorio.nombre,
          especialidad: consultorio.especialidad,
          profesional: consultorio.profesional,
          estado: "ACTIVO",
          acepta_directo: consultorio.acepta_directo,
        },
      });
      consultoriosCreados[consultorio.codigo] = c.id;
      console.log(`  ✓ ${consultorio.codigo} - ${consultorio.nombre}`);
    }
    console.log();

    // ========================================================================
    // 7. CREAR CONFIGURACIONES DE SEDE
    // ========================================================================
    console.log("⚙️  Creando configuraciones de sede...");

    const configuraciones = [
      { clave: "horario_apertura", valor: "07:00", tipo: "STRING" },
      { clave: "horario_cierre", valor: "17:00", tipo: "STRING" },
      { clave: "limite_turnos_diarios", valor: "200", tipo: "INTEGER" },
      { clave: "timeout_no_show", valor: "5", tipo: "INTEGER" }, // minutos
      { clave: "prefijo_admisiones", valor: "A", tipo: "STRING" },
      { clave: "prefijo_consultorio", valor: "C", tipo: "STRING" },
      { clave: "prefijo_prioritario", valor: "P", tipo: "STRING" },
      {
        clave: "dias_atencion",
        valor: '["lunes","martes","miércoles","jueves","viernes"]',
        tipo: "JSON",
      },
      { clave: "qr_dinamico", valor: "true", tipo: "BOOLEAN" },
      { clave: "sonido_tv", valor: "true", tipo: "BOOLEAN" },
    ];

    for (const config of configuraciones) {
      await prisma.configuracionSede.upsert({
        where: {
          sede_id_clave: {
            sede_id: sede.id,
            clave: config.clave,
          },
        },
        update: { valor: config.valor },
        create: {
          sede_id: sede.id,
          clave: config.clave,
          valor: config.valor,
          tipo: config.tipo,
        },
      });
      console.log(`  ✓ ${config.clave} = ${config.valor}`);
    }
    console.log();

    // ========================================================================
    // 8. CREAR SESIÓN DE PANTALLA TV
    // ========================================================================
    console.log("📺 Creando sesiones de TV...");

    const tokenTV = generateSecureToken(64);
    const sesionTV = await prisma.sesionTV.upsert({
      where: { token: tokenTV },
      update: {},
      create: {
        sede_id: sede.id,
        token: tokenTV,
        activo: true,
      },
    });
    console.log(`  ✓ Token TV: ${tokenTV}`);
    console.log(`  ✓ URL pública: http://localhost:3000/tv/${tokenTV}\n`);

    // ========================================================================
    // 9. CREAR PACIENTES DE PRUEBA
    // ========================================================================
    console.log("🧑 Creando pacientes de prueba...");

    const pacientes = [
      {
        tipo_documento: "CC",
        numero_documento: "1234567890",
        nombre_completo: "Juan Carlos López García",
        fecha_nacimiento: new Date("1980-05-15"),
        es_prioritario: false,
      },
      {
        tipo_documento: "CC",
        numero_documento: "2345678901",
        nombre_completo: "María Isabel Sánchez Martínez",
        fecha_nacimiento: new Date("1992-08-22"),
        es_prioritario: false,
      },
      {
        tipo_documento: "CC",
        numero_documento: "3456789012",
        nombre_completo: "Pedro Antonio Rodríguez Díaz",
        fecha_nacimiento: new Date("1965-03-10"),
        es_prioritario: true,
        tipo_prioridad: "ADULTO_MAYOR",
      },
      {
        tipo_documento: "CC",
        numero_documento: "4567890123",
        nombre_completo: "Laura Fernanda Gómez Castro",
        fecha_nacimiento: new Date("1988-12-01"),
        es_prioritario: true,
        tipo_prioridad: "MATERNA",
      },
      {
        tipo_documento: "CC",
        numero_documento: "5678901234",
        nombre_completo: "Carlos Andrés Moreno Ruiz",
        fecha_nacimiento: new Date("2000-07-14"),
        es_prioritario: false,
      },
    ];

    const pacientesCreados: Record<string, string> = {};
    for (const paciente of pacientes) {
      const p = await prisma.paciente.upsert({
        where: {
          tipo_documento_numero_documento: {
            tipo_documento: paciente.tipo_documento as any,
            numero_documento: paciente.numero_documento,
          },
        },
        update: {},
        create: {
          tipo_documento: paciente.tipo_documento as any,
          numero_documento: paciente.numero_documento,
          nombre_completo: paciente.nombre_completo,
          fecha_nacimiento: paciente.fecha_nacimiento,
          es_prioritario: paciente.es_prioritario || false,
          tipo_prioridad: (paciente as any).tipo_prioridad || "NINGUNO",
          consentimiento: true,
          consentimiento_ts: new Date(),
        },
      });
      pacientesCreados[paciente.numero_documento] = p.id;
      console.log(
        `  ✓ ${paciente.nombre_completo} (${paciente.numero_documento})`
      );
    }
    console.log();

    // ========================================================================
    // 10. CREAR TURNOS DE PRUEBA (Fase 1 - En espera)
    // ========================================================================
    console.log("🎫 Creando turnos de prueba...");

    const hoy = new Date();
    let contadorTurnos = 1;

    // Turnos para admisiones
    for (let i = 0; i < 3; i++) {
      const pacienteId = Object.values(pacientesCreados)[i];
      const turno = await prisma.turno.create({
        data: {
          sede_id: sede.id,
          paciente_id: pacienteId,
          codigo_turno: `A-${String(contadorTurnos).padStart(3, "0")}`,
          tipo_cola: "ADMISIONES",
          tipo_servicio: "Medicina General",
          tiene_cita: false,
          estado: "EN_ESPERA",
          es_prioritario: false,
          tipo_prioridad: "NINGUNO",
          fecha_turno: hoy,
          tiempo_estimado: 15,
        },
      });
      contadorTurnos++;
      console.log(`  ✓ Turno de admisiones: ${turno.codigo_turno}`);
    }

    // Turno para consultorio directo
    const pacienteDirecto = Object.values(pacientesCreados)[3];
    const turnoDirecto = await prisma.turno.create({
      data: {
        sede_id: sede.id,
        paciente_id: pacienteDirecto,
        codigo_turno: `C-${String(contadorTurnos).padStart(3, "0")}`,
        tipo_cola: "CONSULTORIO_DIRECTO",
        tipo_servicio: "Laboratorio Clínico",
        tiene_cita: true,
        numero_cita: "LAB-2025-001",
        estado: "EN_ESPERA",
        es_prioritario: true,
        tipo_prioridad: "MATERNA",
        consultorio_id: consultoriosCreados["C03"],
        fecha_turno: hoy,
        tiempo_estimado: 10,
      },
    });
    contadorTurnos++;
    console.log(`  ✓ Turno directo a consultorio: ${turnoDirecto.codigo_turno}`);
    console.log();

    // ========================================================================
    // RESUMEN FINAL
    // ========================================================================
    console.log("════════════════════════════════════════════════════════════");
    console.log("✅ SEED COMPLETADO CON ÉXITO");
    console.log("════════════════════════════════════════════════════════════");
    console.log(`\n📊 DATOS CREADOS:`);
    console.log(`   • 1 Sede: "${sede.nombre}"`);
    console.log(`   • 5 Roles del sistema`);
    console.log(`   • 7 Usuarios de prueba`);
    console.log(`   • 3 Módulos de admisión`);
    console.log(`   • 4 Consultorios`);
    console.log(`   • 10 Configuraciones`);
    console.log(`   • 1 Sesión TV`);
    console.log(`   • 5 Pacientes`);
    console.log(`   • 4 Turnos iniciales`);
    console.log(`\n🔐 USUARIOS DE PRUEBA:`);
    console.log(`   Email: admin@fila-digital.local | Contraseña: Admin123!@#`);
    console.log(`   Email: j.lopez@admisiones.local | Contraseña: Admin123!@#`);
    console.log(`   Email: dr.perez@consultorio.local | Contraseña: Admin123!@#`);
    console.log(`\n📺 PANTALLA TV:`);
    console.log(`   Token: ${tokenTV}`);
    console.log(`   URL: http://localhost:3000/tv/${tokenTV}`);
    console.log(`\n🌐 PRÓXIMOS PASOS:`);
    console.log(`   1. npm run dev                      (inicia backend y frontend)`);
    console.log(`   2. Abre http://localhost:3000       (en tu navegador)`);
    console.log(`   3. Escanea el QR o ve a /paciente   (para ver formulario)`);
    console.log(`   4. Accede a http://localhost:3000/admisiones (con credenciales)`);
    console.log(`\n════════════════════════════════════════════════════════════\n`);
  } catch (error) {
    console.error("❌ Error durante seed:", error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Ejecutar seed
main();
