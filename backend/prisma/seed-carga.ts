/**
 * seed-carga.ts — Carga masiva de datos de prueba
 * Genera ~500 turnos en todos los estados posibles para simular producción
 *
 * Uso: npx tsx prisma/seed-carga.ts
 * Para limpiar: npx tsx prisma/seed-carga.ts --limpiar
 */

import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const LIMPIAR = process.argv.includes("--limpiar");

// ── Helpers de tiempo ────────────────────────────────────────────────────────

function ts(minutosAtras: number): Date {
  return new Date(Date.now() - minutosAtras * 60_000);
}

function horasAtras(h: number, minExtra = 0): Date {
  return ts(h * 60 + minExtra);
}

// ── Datos de prueba ──────────────────────────────────────────────────────────

const NOMBRES_M = ["Carlos", "Juan", "Luis", "Andrés", "Jorge", "Miguel", "Sergio", "Pedro", "Diego", "Alejandro", "Fernando", "Roberto", "Gustavo", "Hernando", "Ricardo", "David", "Camilo", "Felipe", "Santiago", "Nicolás"];
const NOMBRES_F = ["María", "Ana", "Sandra", "Claudia", "Patricia", "Luisa", "Marcela", "Diana", "Laura", "Mónica", "Adriana", "Gloria", "Pilar", "Carmen", "Rosa", "Valentina", "Natalia", "Sofía", "Isabella", "Catalina"];
const APELLIDOS = ["García", "Martínez", "López", "González", "Rodríguez", "Hernández", "Pérez", "Vargas", "Castro", "Jiménez", "Morales", "Reyes", "Torres", "Flores", "Díaz", "Ramos", "Gómez", "Muñoz", "Ruiz", "Ramírez", "Sánchez", "Álvarez", "Medina", "Ortega", "Carrillo"];

const SERVICIOS = [
  "Medicina General",
  "Medicina General",
  "Medicina General",
  "Pediatría",
  "Pediatría",
  "Cardiología",
  "Ginecología",
  "Ortopedia",
  "Dermatología",
  "Neurología",
];

const RAZONES_DEVOLUCION = [
  "Requiere examen previo",
  "Documentación incompleta",
  "Paciente necesita autorización adicional",
  "Error en cita asignada",
  "Requiere validación de aseguradora",
];

const OBSERVACIONES_CANCELADO = [
  "Paciente desistió de la espera",
  "Paciente salió sin avisar",
  "Error al generar turno",
  "Solicitado por el paciente",
];

function nombre(i: number): string {
  const masculino = i % 3 !== 0;
  const pool = masculino ? NOMBRES_M : NOMBRES_F;
  const n = pool[i % pool.length];
  const a1 = APELLIDOS[i % APELLIDOS.length];
  const a2 = APELLIDOS[(i * 7 + 3) % APELLIDOS.length];
  return `${n} ${a1} ${a2}`.toUpperCase();
}

function fechaNacimiento(i: number): Date {
  // Edades entre 5 y 85 años
  const años = 5 + (i * 17 + 3) % 80;
  const d = new Date();
  d.setFullYear(d.getFullYear() - años);
  d.setMonth(i % 12);
  d.setDate((i % 28) + 1);
  return d;
}

function esPrioritario(i: number): { es: boolean; tipo: "ADULTO_MAYOR" | "MATERNA" | "DISCAPACIDAD" | "NINGUNO" } {
  if (i % 12 === 0) return { es: true, tipo: "ADULTO_MAYOR" };
  if (i % 17 === 0) return { es: true, tipo: "MATERNA" };
  if (i % 23 === 0) return { es: true, tipo: "DISCAPACIDAD" };
  return { es: false, tipo: "NINGUNO" };
}

function servicio(i: number): string {
  return SERVICIOS[i % SERVICIOS.length];
}

function tieneCita(i: number): boolean {
  return i % 3 === 0;
}

// ── Módulos y consultorios a crear ───────────────────────────────────────────

const MODULOS_DEF = [
  { numero: 1, nombre: "Módulo 1" },
  { numero: 2, nombre: "Módulo 2" },
  { numero: 3, nombre: "Módulo 3" },
  { numero: 4, nombre: "Módulo 4" },
];

const CONSULTORIOS_DEF = [
  { codigo: "CM01", nombre: "Consultorio 1 — Medicina General", especialidad: "Medicina General", profesional: "Dr. Ramírez Gómez" },
  { codigo: "PD01", nombre: "Consultorio 2 — Pediatría", especialidad: "Pediatría", profesional: "Dra. Martínez Vargas" },
  { codigo: "CA01", nombre: "Consultorio 3 — Cardiología", especialidad: "Cardiología", profesional: "Dr. López Herrera" },
  { codigo: "GN01", nombre: "Consultorio 4 — Ginecología", especialidad: "Ginecología", profesional: "Dra. Rodríguez Pérez" },
  { codigo: "CM02", nombre: "Consultorio 5 — Medicina General", especialidad: "Medicina General", profesional: "Dr. Torres Díaz" },
];

const USUARIOS_ADMISIONES = [
  { nombre: "Auxiliar", apellido: "Módulo 1", email: "modulo1@famisanar.local", password: "Famisanar2024!" },
  { nombre: "Auxiliar", apellido: "Módulo 2", email: "modulo2@famisanar.local", password: "Famisanar2024!" },
  { nombre: "Auxiliar", apellido: "Módulo 3", email: "modulo3@famisanar.local", password: "Famisanar2024!" },
  { nombre: "Auxiliar", apellido: "Módulo 4", email: "modulo4@famisanar.local", password: "Famisanar2024!" },
];

const USUARIOS_CONSULTORIOS = [
  { nombre: "Camilo", apellido: "Ramírez Gómez", email: "dr.ramirez@famisanar.local", password: "Famisanar2024!" },
  { nombre: "Valentina", apellido: "Martínez Vargas", email: "dra.martinez@famisanar.local", password: "Famisanar2024!" },
  { nombre: "Hernando", apellido: "López Herrera", email: "dr.lopez@famisanar.local", password: "Famisanar2024!" },
  { nombre: "Pilar", apellido: "Rodríguez Pérez", email: "dra.rodriguez@famisanar.local", password: "Famisanar2024!" },
  { nombre: "Gustavo", apellido: "Torres Díaz", email: "dr.torres@famisanar.local", password: "Famisanar2024!" },
];

// ── Distribución de 500 turnos ───────────────────────────────────────────────
//
// Estado                 Count  Descripción
// ─────────────────────────────────────────────────────────────────────
// EN_ESPERA (admis)       105   Cola esperando ser llamados a admisiones
// EN_ESPERA (directo)      20   Cola CONSULTORIO_DIRECTO (sin admisiones)
// LLAMADO                   4   Siendo llamados AHORA (uno por módulo)
// EN_ADMISIONES             4   En ventanilla (uno por módulo)
// REGISTRADO               25   Registrados, esperando derivación
// DERIVADO_CONSULTORIO     80   Esperando ser llamados al consultorio
// LLAMADO_CONSULTORIO       5   Llamados al consultorio AHORA
// EN_CONSULTA               5   En consulta (uno por consultorio)
// DEVUELTO_ADMISIONES      12   Devueltos de consulta, en cola admisiones
// COMPLETADO              160   Completados hoy (historial)
// CANCELADO                45   Cancelados hoy
// NO_SHOW                  35   No se presentaron
// ─────────────────────────────────────────────────────────────────────
// TOTAL                   500

async function main() {
  console.log("\n╔══════════════════════════════════════════════════════════╗");
  console.log("║       SEED DE CARGA — FILA DIGITAL (500 turnos)          ║");
  console.log("╚══════════════════════════════════════════════════════════╝\n");

  if (LIMPIAR) {
    await limpiarDatosPrueba();
    return;
  }

  // ── 1. Obtener sede ──────────────────────────────────────────────────────
  const sede = await prisma.sede.findFirst({ where: { activo: true } });
  if (!sede) throw new Error("No hay sede activa. Ejecuta `npx prisma db seed` primero.");
  console.log(`📍 Sede: ${sede.nombre} (${sede.id})\n`);

  // ── 2. Obtener roles ─────────────────────────────────────────────────────
  const rolAdmisiones = await prisma.rol.findUnique({ where: { nombre: "ADMISIONES" } });
  const rolConsultorio = await prisma.rol.findUnique({ where: { nombre: "CONSULTORIO" } });
  if (!rolAdmisiones || !rolConsultorio) throw new Error("Roles no encontrados. Ejecuta el seed base.");

  // ── 3. Crear/obtener módulos ─────────────────────────────────────────────
  console.log("🏢 Creando módulos de admisiones...");
  const modulos = [];
  for (const def of MODULOS_DEF) {
    const m = await prisma.moduloAdmision.upsert({
      where: { sede_id_numero: { sede_id: sede.id, numero: def.numero } },
      update: { nombre: def.nombre },
      create: { sede_id: sede.id, numero: def.numero, nombre: def.nombre, estado: "ACTIVO" },
    });
    modulos.push(m);
    console.log(`  ✓ ${def.nombre} (${m.id})`);
  }
  console.log();

  // ── 4. Crear/obtener consultorios ────────────────────────────────────────
  console.log("🏥 Creando consultorios...");
  const consultorios = [];
  for (const def of CONSULTORIOS_DEF) {
    const c = await prisma.consultorio.upsert({
      where: { sede_id_codigo: { sede_id: sede.id, codigo: def.codigo } },
      update: { nombre: def.nombre },
      create: {
        sede_id: sede.id,
        codigo: def.codigo,
        nombre: def.nombre,
        especialidad: def.especialidad,
        profesional: def.profesional,
        estado: "ACTIVO",
      },
    });
    consultorios.push(c);
    console.log(`  ✓ ${def.nombre}`);
  }
  console.log();

  // ── 5. Crear usuarios de admisiones ─────────────────────────────────────
  console.log("👤 Creando usuarios de admisiones...");
  const usuariosAdmisiones = [];
  for (let i = 0; i < USUARIOS_ADMISIONES.length; i++) {
    const u = USUARIOS_ADMISIONES[i];
    const hash = await bcrypt.hash(u.password, 10);
    const usuario = await prisma.usuario.upsert({
      where: { email: u.email },
      update: {},
      create: { nombre: u.nombre, apellido: u.apellido, email: u.email, passwordHash: hash, estado: "ACTIVO" },
    });
    await prisma.usuarioSedeRol.upsert({
      where: { usuario_id_sede_id_rol_id: { usuario_id: usuario.id, sede_id: sede.id, rol_id: rolAdmisiones.id } },
      update: { activo: true },
      create: { usuario_id: usuario.id, sede_id: sede.id, rol_id: rolAdmisiones.id, activo: true },
    });
    // Asignar a su módulo
    await prisma.moduloAdmision.update({
      where: { id: modulos[i].id },
      data: { usuario_id: usuario.id },
    });
    usuariosAdmisiones.push(usuario);
    console.log(`  ✓ ${u.email} → ${modulos[i].nombre}`);
  }
  console.log();

  // ── 6. Crear usuarios de consultorios ───────────────────────────────────
  console.log("👨‍⚕️ Creando médicos...");
  const usuariosConsultorios = [];
  for (let i = 0; i < USUARIOS_CONSULTORIOS.length; i++) {
    const u = USUARIOS_CONSULTORIOS[i];
    const hash = await bcrypt.hash(u.password, 10);
    const usuario = await prisma.usuario.upsert({
      where: { email: u.email },
      update: {},
      create: { nombre: u.nombre, apellido: u.apellido, email: u.email, passwordHash: hash, estado: "ACTIVO" },
    });
    await prisma.usuarioSedeRol.upsert({
      where: { usuario_id_sede_id_rol_id: { usuario_id: usuario.id, sede_id: sede.id, rol_id: rolConsultorio.id } },
      update: { activo: true },
      create: { usuario_id: usuario.id, sede_id: sede.id, rol_id: rolConsultorio.id, activo: true },
    });
    // Asignar al consultorio
    await prisma.consultorio.update({
      where: { id: consultorios[i].id },
      data: { usuario_id: usuario.id },
    });
    usuariosConsultorios.push(usuario);
    console.log(`  ✓ ${u.email} → ${consultorios[i].nombre}`);
  }
  console.log();

  // ── 7. Contadores de códigos de turno ────────────────────────────────────
  // Buscar últimos códigos para no repetir
  const ultimoCodigos = await prisma.turno.findMany({
    where: { sede_id: sede.id },
    orderBy: { creado_en: "desc" },
    take: 1,
    select: { codigo_turno: true },
  });
  // Iniciar desde 1 (los existentes de prueba usan 900x para no colisionar)
  let cntA = 9001; // ADMISIONES normales
  let cntP = 9001; // Prioritarios
  let cntC = 9001; // CONSULTORIO_DIRECTO

  function codigoTurno(tipoCola: "ADMISIONES" | "CONSULTORIO_DIRECTO", prioritario: boolean): string {
    if (prioritario) return `P${String(cntP++).padStart(4, "0")}`;
    if (tipoCola === "ADMISIONES") return `A${String(cntA++).padStart(4, "0")}`;
    return `C${String(cntC++).padStart(4, "0")}`;
  }

  // ── 8. Crear pacientes y turnos ──────────────────────────────────────────
  console.log("🏃 Generando 500 turnos...\n");

  let creados = 0;
  const turnosActivos: { tipo: "modulo" | "consultorio"; id: string; turnoId: string }[] = [];

  // Función para crear paciente + turno + eventos
  async function crearTurno(opts: {
    idx: number;
    tipoCola: "ADMISIONES" | "CONSULTORIO_DIRECTO";
    estado: string;
    moduloIdx?: number;
    consultorioIdx?: number;
    creado_en: Date;
    extra?: Record<string, any>;
  }) {
    const prio = esPrioritario(opts.idx);
    const docNum = `90${String(opts.idx + 1).padStart(8, "0")}`; // 9000000001..9000000500

    // Paciente
    const paciente = await prisma.paciente.upsert({
      where: { tipo_documento_numero_documento: { tipo_documento: "CC", numero_documento: docNum } },
      update: {},
      create: {
        tipo_documento: "CC",
        numero_documento: docNum,
        nombre_completo: nombre(opts.idx),
        fecha_nacimiento: fechaNacimiento(opts.idx),
        es_prioritario: prio.es,
        tipo_prioridad: prio.tipo,
        consentimiento: true,
        consentimiento_ts: opts.creado_en,
      },
    });

    const codigo = codigoTurno(opts.tipoCola, prio.es);
    const svc = servicio(opts.idx);
    const hasCita = tieneCita(opts.idx);

    const moduloId = opts.moduloIdx !== undefined ? modulos[opts.moduloIdx].id : null;
    const consultorioId = opts.consultorioIdx !== undefined ? consultorios[opts.consultorioIdx].id : null;

    const turnoData: any = {
      sede_id: sede.id,
      paciente_id: paciente.id,
      codigo_turno: codigo,
      tipo_cola: opts.tipoCola,
      tipo_servicio: svc,
      tiene_cita: hasCita,
      numero_cita: hasCita ? `CT${String(opts.idx + 1000).padStart(6, "0")}` : null,
      estado: opts.estado,
      es_prioritario: prio.es,
      tipo_prioridad: prio.tipo,
      fecha_turno: opts.creado_en,
      tiempo_estimado: 15 + (opts.idx % 6) * 5,
      creado_en: opts.creado_en,
      actualizado_en: new Date(),
      ...(moduloId ? { modulo_id: moduloId } : {}),
      ...(consultorioId ? { consultorio_id: consultorioId } : {}),
      ...(opts.extra || {}),
    };

    const turno = await prisma.turno.create({ data: turnoData });

    // Eventos según estado
    const eventos = buildEventos(turno.id, opts.estado, opts.creado_en, moduloId, consultorioId, opts.idx);
    if (eventos.length > 0) {
      await prisma.eventoTurno.createMany({ data: eventos });
    }

    // Registrar si es turno activo en módulo o consultorio
    if (opts.estado === "EN_ADMISIONES" && opts.moduloIdx !== undefined) {
      turnosActivos.push({ tipo: "modulo", id: modulos[opts.moduloIdx].id, turnoId: turno.id });
    }
    if (opts.estado === "EN_CONSULTA" && opts.consultorioIdx !== undefined) {
      turnosActivos.push({ tipo: "consultorio", id: consultorios[opts.consultorioIdx].id, turnoId: turno.id });
    }

    creados++;
    if (creados % 50 === 0) process.stdout.write(`  ↳ ${creados}/500 turnos creados...\n`);
    return turno;
  }

  function buildEventos(
    turnoId: string,
    estadoFinal: string,
    creadoEn: Date,
    moduloId: string | null,
    consultorioId: string | null,
    idx: number
  ) {
    const eventos: any[] = [];
    const t0 = creadoEn.getTime();
    const userAdmIdx = moduloId ? modulos.findIndex((m) => m.id === moduloId) : idx % 4;
    const userAdm = usuariosAdmisiones[userAdmIdx]?.id || usuariosAdmisiones[0].id;
    const userConsIdx = consultorioId ? consultorios.findIndex((c) => c.id === consultorioId) : idx % 5;
    const userCons = usuariosConsultorios[userConsIdx]?.id || usuariosConsultorios[0].id;

    // Siempre: TURNO_CREADO
    eventos.push({
      turno_id: turnoId,
      estado_anterior: null,
      estado_nuevo: "EN_ESPERA",
      tipo_evento: "TURNO_CREADO",
      fuente: "SISTEMA",
      usuario_id: null,
      timestamp: new Date(t0),
    });

    const ESTADOS_ORDEN = [
      "EN_ESPERA",
      "LLAMADO",
      "EN_ADMISIONES",
      "REGISTRADO",
      "DERIVADO_CONSULTORIO",
      "LLAMADO_CONSULTORIO",
      "EN_CONSULTA",
      "COMPLETADO",
    ];

    const ESTADOS_DEVUELTA = ["EN_ESPERA", "LLAMADO", "EN_ADMISIONES", "DEVUELTO_ADMISIONES"];
    const ESTADOS_CANCELADO = ["EN_ESPERA", "CANCELADO"];
    const ESTADOS_NOSHOW = ["EN_ESPERA", "LLAMADO", "NO_SHOW"];

    let estadosPath: string[] = [];

    if (estadoFinal === "CANCELADO") {
      estadosPath = ESTADOS_CANCELADO;
    } else if (estadoFinal === "NO_SHOW") {
      estadosPath = ESTADOS_NOSHOW;
    } else if (estadoFinal === "DEVUELTO_ADMISIONES") {
      estadosPath = ESTADOS_DEVUELTA;
    } else {
      // Normal path up to estadoFinal
      const idx2 = ESTADOS_ORDEN.indexOf(estadoFinal);
      estadosPath = idx2 >= 0 ? ESTADOS_ORDEN.slice(0, idx2 + 1) : ["EN_ESPERA", estadoFinal];
    }

    let tOffset = 2; // 2 minutos después del TURNO_CREADO
    for (let i = 1; i < estadosPath.length; i++) {
      const estadoAnterior = estadosPath[i - 1];
      const estadoNuevo = estadosPath[i];
      tOffset += 3 + (idx % 7); // entre 3-9 min entre estados
      const ts = new Date(t0 + tOffset * 60_000);

      let tipoEvento = "TURNO_CREADO";
      let fuente: string = "SISTEMA";

      switch (estadoNuevo) {
        case "LLAMADO":
        case "LLAMADO_CONSULTORIO":
          tipoEvento = "TURNO_LLAMADO";
          fuente = estadoNuevo === "LLAMADO" ? "ADMISIONES" : "CONSULTORIO";
          break;
        case "EN_ADMISIONES":
          tipoEvento = "TURNO_EN_ATENCION";
          fuente = "ADMISIONES";
          break;
        case "REGISTRADO":
          tipoEvento = "TURNO_REGISTRADO";
          fuente = "ADMISIONES";
          break;
        case "DERIVADO_CONSULTORIO":
          tipoEvento = "TURNO_DERIVADO";
          fuente = "ADMISIONES";
          break;
        case "EN_CONSULTA":
          tipoEvento = "TURNO_EN_ATENCION";
          fuente = "CONSULTORIO";
          break;
        case "COMPLETADO":
          tipoEvento = "TURNO_COMPLETADO";
          fuente = "CONSULTORIO";
          break;
        case "DEVUELTO_ADMISIONES":
          tipoEvento = "TURNO_DEVUELTO";
          fuente = "CONSULTORIO";
          break;
        case "CANCELADO":
          tipoEvento = "TURNO_CANCELADO";
          fuente = "PACIENTE";
          break;
        case "NO_SHOW":
          tipoEvento = "TURNO_NO_SHOW";
          fuente = "ADMISIONES";
          break;
      }

      const esConsulta = ["EN_CONSULTA", "COMPLETADO", "LLAMADO_CONSULTORIO"].includes(estadoNuevo);
      const userId = esConsulta ? userCons : userAdm;

      eventos.push({
        turno_id: turnoId,
        estado_anterior: estadoAnterior,
        estado_nuevo: estadoNuevo,
        tipo_evento: tipoEvento,
        fuente: fuente,
        usuario_id: fuente === "PACIENTE" || fuente === "SISTEMA" ? null : userId,
        timestamp: ts,
      });
    }

    return eventos;
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 1: EN_ESPERA — cola de admisiones (105 turnos)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 1/12 — EN_ESPERA admisiones (105)...");
  for (let i = 0; i < 105; i++) {
    await crearTurno({
      idx: i,
      tipoCola: "ADMISIONES",
      estado: "EN_ESPERA",
      creado_en: ts(5 + i * 2), // llegan cada ~2 minutos, el más reciente hace 5 min
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 2: EN_ESPERA — CONSULTORIO_DIRECTO (20 turnos)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 2/12 — EN_ESPERA consultorio directo (20)...");
  for (let i = 0; i < 20; i++) {
    await crearTurno({
      idx: 105 + i,
      tipoCola: "CONSULTORIO_DIRECTO",
      estado: "EN_ESPERA",
      creado_en: ts(10 + i * 3),
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 3: LLAMADO — uno por módulo (4 turnos)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 3/12 — LLAMADO (4, uno por módulo)...");
  for (let m = 0; m < 4; m++) {
    await crearTurno({
      idx: 125 + m,
      tipoCola: "ADMISIONES",
      estado: "LLAMADO",
      moduloIdx: m,
      creado_en: ts(45 + m * 8),
      extra: {
        tiempo_inicio_llamado: ts(2 + m),
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 4: EN_ADMISIONES — uno por módulo (4 turnos)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 4/12 — EN_ADMISIONES (4, uno por módulo)...");
  for (let m = 0; m < 4; m++) {
    await crearTurno({
      idx: 129 + m,
      tipoCola: "ADMISIONES",
      estado: "EN_ADMISIONES",
      moduloIdx: m,
      creado_en: ts(55 + m * 10),
      extra: {
        tiempo_inicio_llamado: ts(20 + m * 5),
        tiempo_inicio_atencion: ts(15 + m * 4),
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 5: REGISTRADO (25 turnos)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 5/12 — REGISTRADO (25)...");
  for (let i = 0; i < 25; i++) {
    const mIdx = i % 4;
    await crearTurno({
      idx: 133 + i,
      tipoCola: "ADMISIONES",
      estado: "REGISTRADO",
      moduloIdx: mIdx,
      creado_en: ts(90 + i * 4),
      extra: {
        tiempo_inicio_llamado: ts(80 + i * 4),
        tiempo_inicio_atencion: ts(75 + i * 4),
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 6: DERIVADO_CONSULTORIO (80 turnos)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 6/12 — DERIVADO_CONSULTORIO (80)...");
  for (let i = 0; i < 80; i++) {
    const mIdx = i % 4;
    const cIdx = i % 5;
    await crearTurno({
      idx: 158 + i,
      tipoCola: "ADMISIONES",
      estado: "DERIVADO_CONSULTORIO",
      moduloIdx: mIdx,
      consultorioIdx: cIdx,
      creado_en: ts(120 + i * 3),
      extra: {
        tiempo_inicio_llamado: ts(110 + i * 3),
        tiempo_inicio_atencion: ts(100 + i * 3),
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 7: LLAMADO_CONSULTORIO (5 turnos)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 7/12 — LLAMADO_CONSULTORIO (5)...");
  for (let c = 0; c < 5; c++) {
    await crearTurno({
      idx: 238 + c,
      tipoCola: "ADMISIONES",
      estado: "LLAMADO_CONSULTORIO",
      consultorioIdx: c,
      creado_en: ts(180 + c * 15),
      extra: {
        tiempo_inicio_llamado: ts(175 + c * 15),
        tiempo_inicio_atencion: ts(160 + c * 15),
        tiempo_inicio_llamado: ts(4 + c), // llamado al consultorio hace pocos minutos
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 8: EN_CONSULTA (5 turnos, uno por consultorio)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 8/12 — EN_CONSULTA (5)...");
  for (let c = 0; c < 5; c++) {
    await crearTurno({
      idx: 243 + c,
      tipoCola: "ADMISIONES",
      estado: "EN_CONSULTA",
      moduloIdx: c % 4,
      consultorioIdx: c,
      creado_en: ts(200 + c * 20),
      extra: {
        tiempo_inicio_llamado: ts(190 + c * 20),
        tiempo_inicio_atencion: ts(185 + c * 20),
        tiempo_inicio_atencion: ts(10 + c * 3), // en consulta desde hace ~10 minutos
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 9: DEVUELTO_ADMISIONES (12 turnos)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 9/12 — DEVUELTO_ADMISIONES (12)...");
  for (let i = 0; i < 12; i++) {
    const mIdx = i % 4;
    const cIdx = i % 5;
    await crearTurno({
      idx: 248 + i,
      tipoCola: "ADMISIONES",
      estado: "DEVUELTO_ADMISIONES",
      moduloIdx: mIdx,
      consultorioIdx: cIdx,
      creado_en: ts(220 + i * 10),
      extra: {
        tiempo_inicio_llamado: ts(210 + i * 10),
        tiempo_inicio_atencion: ts(200 + i * 10),
        razon_devolucion: RAZONES_DEVOLUCION[i % RAZONES_DEVOLUCION.length],
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 10: COMPLETADO (160 turnos) — historial del día
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 10/12 — COMPLETADO (160)...");
  for (let i = 0; i < 160; i++) {
    const mIdx = i % 4;
    const cIdx = i % 5;
    const minutosAtras = 240 + i * 3; // entre 4 y ~12 horas atrás
    const duracionAdmision = 5 + (i % 8);
    const duracionConsulta = 8 + (i % 12);

    await crearTurno({
      idx: 260 + i,
      tipoCola: "ADMISIONES",
      estado: "COMPLETADO",
      moduloIdx: mIdx,
      consultorioIdx: cIdx,
      creado_en: ts(minutosAtras + 30),
      extra: {
        tiempo_inicio_llamado: ts(minutosAtras + 25),
        tiempo_inicio_atencion: ts(minutosAtras + duracionAdmision + 20),
        tiempo_fin_atencion: ts(minutosAtras - duracionConsulta),
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 11: CANCELADO (45 turnos)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 11/12 — CANCELADO (45)...");
  for (let i = 0; i < 45; i++) {
    await crearTurno({
      idx: 420 + i,
      tipoCola: i % 4 === 0 ? "CONSULTORIO_DIRECTO" : "ADMISIONES",
      estado: "CANCELADO",
      creado_en: ts(180 + i * 5),
      extra: {
        observaciones: OBSERVACIONES_CANCELADO[i % OBSERVACIONES_CANCELADO.length],
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Bloque 12: NO_SHOW (35 turnos)
  // ────────────────────────────────────────────────────────────────────────────
  console.log("📋 Bloque 12/12 — NO_SHOW (35)...");
  for (let i = 0; i < 35; i++) {
    await crearTurno({
      idx: 465 + i,
      tipoCola: "ADMISIONES",
      estado: "NO_SHOW",
      moduloIdx: i % 4,
      creado_en: ts(200 + i * 6),
      extra: {
        tiempo_inicio_llamado: ts(190 + i * 6),
        observaciones: `No se presentó — ${new Date().toLocaleDateString("es-CO")}`,
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Actualizar turno_actual_id en módulos y consultorios
  // ────────────────────────────────────────────────────────────────────────────
  console.log("\n🔗 Vinculando turno_actual_id en módulos y consultorios...");
  for (const activo of turnosActivos) {
    if (activo.tipo === "modulo") {
      await prisma.moduloAdmision.update({
        where: { id: activo.id },
        data: { turno_actual_id: activo.turnoId, turno_actual_inicio: new Date() },
      });
    } else {
      await prisma.consultorio.update({
        where: { id: activo.id },
        data: { turno_actual_id: activo.turnoId, turno_actual_inicio: new Date() },
      });
    }
  }
  console.log(`  ✓ ${turnosActivos.length} vínculos actualizados\n`);

  // ── Resumen ──────────────────────────────────────────────────────────────
  const conteo = await prisma.turno.groupBy({
    by: ["estado"],
    where: { sede_id: sede.id },
    _count: { _all: true },
    orderBy: { estado: "asc" },
  });

  console.log("╔══════════════════════════════════════════════════════════╗");
  console.log("║                  RESUMEN DE CARGA                        ║");
  console.log("╠══════════════════════════════════════════════════════════╣");
  for (const r of conteo) {
    const label = r.estado.padEnd(25);
    const cnt = String(r._count._all).padStart(5);
    console.log(`║  ${label}  ${cnt} turnos                       ║`);
  }
  const total = conteo.reduce((s, r) => s + r._count._all, 0);
  console.log("╠══════════════════════════════════════════════════════════╣");
  console.log(`║  ${"TOTAL".padEnd(25)}  ${String(total).padStart(5)} turnos                       ║`);
  console.log("╠══════════════════════════════════════════════════════════╣");
  console.log("║                                                           ║");
  console.log("║  🔐 CREDENCIALES DE PRUEBA:                               ║");
  console.log("║  Módulo 1:    modulo1@famisanar.local  / Famisanar2024!  ║");
  console.log("║  Módulo 2:    modulo2@famisanar.local  / Famisanar2024!  ║");
  console.log("║  Módulo 3:    modulo3@famisanar.local  / Famisanar2024!  ║");
  console.log("║  Módulo 4:    modulo4@famisanar.local  / Famisanar2024!  ║");
  console.log("║  Dr. Ramírez: dr.ramirez@famisanar.local / Famisanar2024!║");
  console.log("║  Dra. Martínez: dra.martinez@famisanar.local             ║");
  console.log("║  Dr. López:   dr.lopez@famisanar.local                   ║");
  console.log("║  Dra. Rodríguez: dra.rodriguez@famisanar.local           ║");
  console.log("║  Dr. Torres:  dr.torres@famisanar.local / Famisanar2024! ║");
  console.log("║  (todas: contraseña Famisanar2024!)                      ║");
  console.log("╚══════════════════════════════════════════════════════════╝\n");
  console.log("✅  Carga completada. Abre el sistema y prueba todos los flujos.\n");
}

// ── Función de limpieza ──────────────────────────────────────────────────────

async function limpiarDatosPrueba() {
  console.log("🧹 Limpiando datos de prueba (documentos 9000000001-9000000500)...\n");

  const pacientes = await prisma.paciente.findMany({
    where: {
      numero_documento: { startsWith: "90" },
      tipo_documento: "CC",
    },
    select: { id: true },
  });

  const pacienteIds = pacientes.map((p) => p.id);
  console.log(`  Encontrados ${pacienteIds.length} pacientes de prueba`);

  // Limpiar turno_actual_id antes de borrar turnos
  await prisma.moduloAdmision.updateMany({ data: { turno_actual_id: null, turno_actual_inicio: null } });
  await prisma.consultorio.updateMany({ data: { turno_actual_id: null, turno_actual_inicio: null } });

  const turnos = await prisma.turno.findMany({
    where: { paciente_id: { in: pacienteIds } },
    select: { id: true },
  });
  const turnoIds = turnos.map((t) => t.id);
  console.log(`  Encontrados ${turnoIds.length} turnos de prueba`);

  await prisma.eventoTurno.deleteMany({ where: { turno_id: { in: turnoIds } } });
  await prisma.turno.deleteMany({ where: { id: { in: turnoIds } } });
  await prisma.paciente.deleteMany({ where: { id: { in: pacienteIds } } });

  // Limpiar usuarios de prueba (no el admin/coordinador)
  const emailsPrueba = [
    ...USUARIOS_ADMISIONES.map((u) => u.email),
    ...USUARIOS_CONSULTORIOS.map((u) => u.email),
  ];
  for (const email of emailsPrueba) {
    const u = await prisma.usuario.findUnique({ where: { email } });
    if (u) {
      await prisma.usuarioSedeRol.deleteMany({ where: { usuario_id: u.id } });
      await prisma.usuario.delete({ where: { id: u.id } });
    }
  }

  console.log("\n✅  Limpieza completada.\n");
}

main()
  .catch((e) => {
    console.error("\n❌ Error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
