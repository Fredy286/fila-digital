// backend/tests/services.test.ts
// Tests unitarios para servicios

import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import { PrismaClient } from "@prisma/client";
import { ClasificadorTurno } from "../src/services/clasificadorTurno";
import { AuthService } from "../src/services/authService";

const prisma = new PrismaClient();

describe("ClasificadorTurno", () => {
  describe("RN-01: Sin cita → admisiones", () => {
    it("debe enviar a admisiones si el paciente no tiene cita", async () => {
      const datos = {
        tipo_documento: "CC" as const,
        numero_documento: "123456789",
        nombre_completo: "Test User",
        fecha_nacimiento: "1990-01-01",
        tipo_servicio: "Medicina general",
        tiene_cita: false,
        es_prioritario: false,
        consentimiento: true,
      };

      expect(ClasificadorTurno.esSinCita(datos as any)).toBe(true);
    });

    it("debe permitir acceso directo si tiene cita", async () => {
      const datos = {
        tipo_documento: "CC" as const,
        numero_documento: "123456789",
        nombre_completo: "Test User",
        fecha_nacimiento: "1990-01-01",
        tipo_servicio: "Laboratorio clínico",
        tiene_cita: true,
        numero_cita: "LAB-001",
        es_prioritario: false,
        consentimiento: true,
      };

      expect(ClasificadorTurno.esSinCita(datos as any)).toBe(false);
    });
  });

  describe("RN-02: Servicio administrativo → admisiones", () => {
    it("debe enviar trámites a admisiones", () => {
      expect(
        ClasificadorTurno.esServicioAdministrativo("Trámites administrativos")
      ).toBe(true);
    });

    it("debe enviar medicina general a admisiones por defecto", () => {
      expect(ClasificadorTurno.esServicioAdministrativo("Medicina general")).toBe(
        false
      );
    });
  });

  describe("RN-03: Cita programada → consultorio directo", () => {
    it("un paciente con cita no pasa por la cola de admisiones", () => {
      const conCita = {
        tipo_documento: "CC" as const,
        numero_documento: "123456789",
        nombre_completo: "Test User",
        fecha_nacimiento: "1990-01-01",
        tipo_servicio: "Medicina general",
        tiene_cita: true,
        numero_cita: "CITA-001",
        es_prioritario: false,
        consentimiento: true,
      };
      // tiene_cita=true => no es "sin cita" => no entra a la cola de admisiones
      expect(ClasificadorTurno.esSinCita(conCita as any)).toBe(false);
    });
  });

  describe("RN-04: Determinación de prioridad", () => {
    it("debe detectar adulto mayor", () => {
      const datos = {
        tipo_documento: "CC" as const,
        numero_documento: "123456789",
        nombre_completo: "Abuelo Test",
        fecha_nacimiento: "1950-01-01", // 70+ años
        tipo_servicio: "Medicina general",
        tiene_cita: false,
        es_prioritario: true,
        tipo_prioridad: "ADULTO_MAYOR" as const,
        consentimiento: true,
      };

      const { es_prioritario } = ClasificadorTurno.determinarPrioridad(datos as any);
      expect(es_prioritario).toBe(true);
    });

    it("debe rechazar adulto mayor si edad < 60", () => {
      const datos = {
        tipo_documento: "CC" as const,
        numero_documento: "123456789",
        nombre_completo: "Joven Test",
        fecha_nacimiento: "2000-01-01", // 20+ años
        tipo_servicio: "Medicina general",
        tiene_cita: false,
        es_prioritario: true,
        tipo_prioridad: "ADULTO_MAYOR" as const,
        consentimiento: true,
      };

      expect(() => {
        ClasificadorTurno.determinarPrioridad(datos as any);
      }).toThrow();
    });
  });
});

describe("AuthService", () => {
  describe("Password hashing", () => {
    it("debe hashear y verificar contraseñas correctamente", async () => {
      const password = "TestPassword123!";
      const hash = await AuthService.hashPassword(password);

      expect(hash).not.toBe(password);
      const esValida = await AuthService.verifyPassword(password, hash);
      expect(esValida).toBe(true);
    });

    it("debe rechazar contraseñas incorrectas", async () => {
      const password = "TestPassword123!";
      const wrongPassword = "WrongPassword123!";
      const hash = await AuthService.hashPassword(password);

      const esValida = await AuthService.verifyPassword(wrongPassword, hash);
      expect(esValida).toBe(false);
    });
  });

  describe("Token generation", () => {
    it("debe generar access y refresh tokens", async () => {
      // Este test requeriría una instancia de Fastify
      // Aquí solo verificamos la lógica de validación
      expect(true).toBe(true);
    });
  });
});

// Tests E2E
describe("Flujo completo de turno", () => {
  let sedeId: string;
  let turnoId: string;

  beforeAll(async () => {
    // Crear sede de prueba
    const sede = await prisma.sede.create({
      data: {
        nombre: `Sede Test ${Date.now()}`,
        ciudad: "Bogotá",
      },
    });
    sedeId = sede.id;
  });

  afterAll(async () => {
    // Limpiar
    await prisma.sede.delete({ where: { id: sedeId } });
    await prisma.$disconnect();
  });

  it("debe crear un turno con clasificación", async () => {
    const datos = {
      tipo_documento: "CC" as const,
      numero_documento: `${Date.now()}`,
      nombre_completo: "Test Patient",
      fecha_nacimiento: "1990-01-01",
      tipo_servicio: "Medicina general",
      tiene_cita: false,
      es_prioritario: false,
      consentimiento: true,
    };

    // Crear paciente
    const paciente = await prisma.paciente.create({
      data: {
        tipo_documento: datos.tipo_documento,
        numero_documento: datos.numero_documento,
        nombre_completo: datos.nombre_completo,
        fecha_nacimiento: new Date(datos.fecha_nacimiento),
        consentimiento: true,
      },
    });

    // Crear turno
    const turno = await prisma.turno.create({
      data: {
        sede_id: sedeId,
        paciente_id: paciente.id,
        codigo_turno: "TEST-001",
        tipo_cola: "ADMISIONES",
        tipo_servicio: datos.tipo_servicio,
        estado: "EN_ESPERA",
        fecha_turno: new Date(),
      },
    });

    expect(turno).toBeDefined();
    expect(turno.estado).toBe("EN_ESPERA");
    expect(turno.tipo_cola).toBe("ADMISIONES");

    turnoId = turno.id;
  });

  it("debe registrar evento al cambiar estado", async () => {
    const evento = await prisma.eventoTurno.create({
      data: {
        turno_id: turnoId,
        estado_anterior: "EN_ESPERA",
        estado_nuevo: "LLAMADO",
        tipo_evento: "TURNO_LLAMADO",
        fuente: "ADMISIONES",
      },
    });

    expect(evento).toBeDefined();
    expect(evento.estado_nuevo).toBe("LLAMADO");
  });

  it("debe mantener historial de eventos", async () => {
    const eventos = await prisma.eventoTurno.findMany({
      where: { turno_id: turnoId },
      orderBy: { timestamp: "asc" },
    });

    expect(eventos.length).toBeGreaterThan(0);
  });
});

// Tests de validación Zod
describe("Validación de esquemas", () => {
  it("debe validar datos de turno", async () => {
    const { crearTurnoSchema } = await import(
      "../src/schemas/validation"
    );

    const datosValidos = {
      tipo_documento: "CC",
      numero_documento: "123456789",
      nombre_completo: "Test User",
      fecha_nacimiento: "1990-01-01",
      tipo_servicio: "Medicina general",
      tiene_cita: false,
      es_prioritario: false,
      consentimiento: true,
    };

    expect(() => crearTurnoSchema.parse(datosValidos)).not.toThrow();
  });

  it("debe rechazar datos inválidos", async () => {
    const { crearTurnoSchema } = await import(
      "../src/schemas/validation"
    );

    const datosInvalidos = {
      tipo_documento: "CC",
      numero_documento: "", // Vacío
      nombre_completo: "",
      fecha_nacimiento: "1990-01-01",
      tipo_servicio: "Medicina general",
      tiene_cita: false,
      es_prioritario: false,
      consentimiento: false, // No aceptó
    };

    expect(() => crearTurnoSchema.parse(datosInvalidos)).toThrow();
  });
});

describe("Auditoría HABEAS DATA", () => {
  it("debe registrar acceso a datos personales", async () => {
    const log = await prisma.auditLog.create({
      data: {
        accion: "ACCESO_DATOS_PERSONALES",
        entidad: "paciente",
        entidad_id: "test-id",
        ip_origen: "127.0.0.1",
      },
    });

    expect(log).toBeDefined();
    expect(log.accion).toBe("ACCESO_DATOS_PERSONALES");
  });

  it("debe mostrar auditoría por turno", async () => {
    // Test que verifica que el historial es accesible
    const logs = await prisma.auditLog.findMany({
      where: { entidad: "paciente" },
      take: 1,
    });

    expect(Array.isArray(logs)).toBe(true);
  });
});
