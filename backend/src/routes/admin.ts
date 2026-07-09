// backend/src/routes/admin.ts
// Rutas de administración — COORDINADOR_SEDE y SUPERADMIN

import { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { AuditLogService } from "../services/auditLogService";
import { requireSedeAccess, sedeAutorizada, rechazarSedeAjena } from "../middleware";

export async function adminRouter(fastify: FastifyInstance) {
  function getRol(request: any): string {
    return (request as any).requestCtx?.rol || "";
  }

  /**
   * Verifica que el usuario objetivo puede ser gestionado por quien hace la
   * petición: el SUPERADMIN gestiona a cualquiera; un coordinador solo a
   * usuarios de su propia sede y nunca a un SUPERADMIN.
   */
  async function usuarioGestionable(
    request: any,
    reply: any,
    usuarioId: string
  ): Promise<boolean> {
    const target = await prisma.usuario.findUnique({
      where: { id: usuarioId },
      include: { sedeRoles: { include: { rol: { select: { nombre: true } } } } },
    });
    if (!target) {
      reply.code(404).send({
        success: false,
        error: { message: "Usuario no encontrado" },
        timestamp: new Date(),
      });
      return false;
    }
    const context = (request as any).requestCtx;
    if (context?.rol === "SUPERADMIN") return true;
    const esSuperadmin = target.sedeRoles.some((sr) => sr.rol.nombre === "SUPERADMIN");
    const mismaSede = target.sedeRoles.some((sr) => sr.sede_id === context?.sedeId);
    if (esSuperadmin || !mismaSede) {
      rechazarSedeAjena(reply);
      return false;
    }
    return true;
  }

  function verificarCoordinadorOSuperAdmin(rol: string) {
    if (rol !== "SUPERADMIN" && rol !== "COORDINADOR_SEDE") {
      throw new Error("No tiene permiso para esta acción");
    }
  }

  function verificarSuperAdmin(rol: string) {
    if (rol !== "SUPERADMIN") {
      throw new Error("Esta acción requiere permisos de superadministrador");
    }
  }

  // ============================================================================
  // SEDES — solo SUPERADMIN (para escalar a múltiples sedes)
  // ============================================================================

  /**
   * GET /api/admin/sedes
   * Listar todas las sedes — solo SUPERADMIN
   */
  fastify.get(
    "/sedes",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarSuperAdmin(rol);

      const sedes = await prisma.sede.findMany({
        orderBy: { nombre: "asc" },
        include: {
          _count: { select: { usuarios: true, modulos: true, consultorios: true } },
        },
      });

      return reply.send({
        success: true,
        data: sedes.map((s) => ({
          id: s.id,
          nombre: s.nombre,
          direccion: s.direccion,
          ciudad: s.ciudad,
          activo: s.activo,
          creado_en: s.creado_en,
          usuarios: s._count.usuarios,
          modulos: s._count.modulos,
          consultorios: s._count.consultorios,
        })),
        timestamp: new Date(),
      });
    }
  );

  /**
   * POST /api/admin/sedes
   * Crear una nueva sede — solo SUPERADMIN
   */
  fastify.post<{ Body: any }>(
    "/sedes",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarSuperAdmin(rol);

      const { nombre, direccion, ciudad } = request.body as any;
      if (!nombre || !String(nombre).trim()) {
        return reply.code(400).send({
          success: false,
          error: { message: "El nombre de la sede es obligatorio" },
          timestamp: new Date(),
        });
      }

      const existente = await prisma.sede.findUnique({ where: { nombre: String(nombre).trim() } });
      if (existente) {
        return reply.code(409).send({
          success: false,
          error: { message: "Ya existe una sede con ese nombre" },
          timestamp: new Date(),
        });
      }

      const sede = await prisma.sede.create({
        data: {
          nombre: String(nombre).trim(),
          direccion: direccion || null,
          ciudad: ciudad || null,
          activo: true,
        },
      });

      await AuditLogService.log({
        usuario_id: (request as any).requestCtx?.usuarioId,
        sede_id: sede.id,
        accion: "SEDE_CREADA",
        entidad: "sede",
        entidad_id: sede.id,
        ip_origen: request.ip,
        user_agent: request.headers["user-agent"],
        metodo_http: "POST",
        endpoint_api: "/api/admin/sedes",
        status_respuesta: 201,
        datos_despues: { nombre: sede.nombre },
      });

      return reply.code(201).send({
        success: true,
        data: { id: sede.id, nombre: sede.nombre },
        message: "Sede creada. Ahora puede crear usuarios, módulos y consultorios para ella.",
        timestamp: new Date(),
      });
    }
  );

  // ============================================================================
  // USUARIOS
  // ============================================================================

  /**
   * GET /api/admin/usuarios
   * Listar usuarios de la sede
   * COORDINADOR: no ve SUPERADMIN | SUPERADMIN: ve todos
   */
  fastify.get(
    "/usuarios",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const context = (request as any).requestCtx;
      const sedeId = (request.query as any).sede_id || context?.sedeId;

      if (!sedeAutorizada(request, sedeId)) return rechazarSedeAjena(reply);

      const usuarios = await prisma.usuario.findMany({
        where: sedeId
          ? { sedeRoles: { some: { sede_id: sedeId } } }
          : undefined,
        include: {
          sedeRoles: {
            include: {
              rol: { select: { nombre: true } },
              sede: { select: { id: true, nombre: true } },
            },
          },
        },
        orderBy: { nombre: "asc" },
        take: 200,
      });

      let filtrados = usuarios;

      // COORDINADOR_SEDE no puede ver usuarios SUPERADMIN
      if (rol === "COORDINADOR_SEDE") {
        filtrados = usuarios.filter(
          (u) => !u.sedeRoles.some((sr) => sr.rol.nombre === "SUPERADMIN")
        );
      }

      const data = filtrados.map((u) => ({
        id: u.id,
        nombre: u.nombre,
        email: u.email,
        estado: u.estado,
        creado_en: u.creado_en,
        sedeRoles: u.sedeRoles.map((sr) => ({
          rol: sr.rol.nombre,
          sede: sr.sede.nombre,
          activo: sr.activo,
        })),
      }));

      return reply.send({ success: true, data, timestamp: new Date() });
    }
  );

  /**
   * POST /api/admin/usuarios
   * Crear nuevo usuario
   * COORDINADOR no puede crear SUPERADMIN
   */
  fastify.post<{ Body: any }>(
    "/usuarios",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const { nombre, email, password, rol_nombre, sede_id } = request.body as any;

      if (!nombre || !email || !password || !rol_nombre || !sede_id) {
        return reply.code(400).send({
          success: false,
          error: { message: "Faltan campos: nombre, email, password, rol_nombre, sede_id" },
        });
      }

      // COORDINADOR no puede crear SUPERADMIN
      if (rol_nombre === "SUPERADMIN" && rol !== "SUPERADMIN") {
        return reply.code(403).send({
          success: false,
          error: { message: "No tiene permiso para crear usuarios SUPERADMIN" },
        });
      }

      // Solo puede crear usuarios en su propia sede (salvo SUPERADMIN)
      if (!sedeAutorizada(request, sede_id)) return rechazarSedeAjena(reply);

      const existing = await prisma.usuario.findUnique({ where: { email } });
      if (existing) {
        return reply.code(409).send({
          success: false,
          error: { message: "Ya existe un usuario con ese correo" },
        });
      }

      const rolObj = await prisma.rol.findFirst({ where: { nombre: rol_nombre } });
      if (!rolObj) {
        return reply.code(400).send({
          success: false,
          error: { message: `Rol '${rol_nombre}' no existe` },
        });
      }

      const hash = await bcrypt.hash(password, 10);

      const usuario = await prisma.usuario.create({
        data: {
          nombre,
          email,
          passwordHash: hash,
          estado: "ACTIVO",
          sedeRoles: {
            create: { sede_id, rol_id: rolObj.id, activo: true },
          },
        },
      });

      return reply.code(201).send({
        success: true,
        data: { id: usuario.id, nombre: usuario.nombre, email: usuario.email },
        timestamp: new Date(),
      });
    }
  );

  /**
   * PATCH /api/admin/usuarios/:id/activar
   */
  fastify.patch<{ Params: { id: string } }>(
    "/usuarios/:id/activar",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      if (!(await usuarioGestionable(request, reply, request.params.id))) return;

      await prisma.usuario.update({
        where: { id: request.params.id },
        data: { estado: "ACTIVO" },
      });

      return reply.send({ success: true, message: "Usuario activado", timestamp: new Date() });
    }
  );

  /**
   * PATCH /api/admin/usuarios/:id/desactivar
   */
  fastify.patch<{ Params: { id: string } }>(
    "/usuarios/:id/desactivar",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      if (!(await usuarioGestionable(request, reply, request.params.id))) return;

      await prisma.usuario.update({
        where: { id: request.params.id },
        data: { estado: "INACTIVO" },
      });

      return reply.send({ success: true, message: "Usuario desactivado", timestamp: new Date() });
    }
  );

  /**
   * DELETE /api/admin/usuarios/:id
   * Eliminar usuario permanentemente — solo SUPERADMIN
   */
  fastify.delete<{ Params: { id: string } }>(
    "/usuarios/:id",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarSuperAdmin(rol);

      // No permitir eliminar al propio usuario
      const context = (request as any).requestCtx;
      if (context?.usuarioId === request.params.id) {
        return reply.code(400).send({
          success: false,
          error: { message: "No puede eliminar su propio usuario" },
        });
      }

      // Verificar existencia para devolver 404 en lugar de un 500 no controlado
      const usuarioExiste = await prisma.usuario.findUnique({
        where: { id: request.params.id },
        select: { id: true },
      });
      if (!usuarioExiste) {
        return reply.code(404).send({
          success: false,
          error: { message: "Usuario no encontrado" },
          timestamp: new Date(),
        });
      }

      // Los UsuarioSedeRol se borran en cascada (onDelete: Cascade en el schema),
      // de forma atómica a nivel de base de datos. No hace falta el deleteMany manual.
      await prisma.usuario.delete({ where: { id: request.params.id } });

      return reply.send({ success: true, message: "Usuario eliminado", timestamp: new Date() });
    }
  );

  /**
   * POST /api/admin/usuarios/:id/reset-password
   */
  fastify.post<{ Params: { id: string } }>(
    "/usuarios/:id/reset-password",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      if (!(await usuarioGestionable(request, reply, request.params.id))) return;

      // Contraseña temporal verdaderamente aleatoria (12 chars base64url)
      const tempPassword = crypto.randomBytes(9).toString("base64url");
      const hash = await bcrypt.hash(tempPassword, 10);

      await prisma.usuario.update({
        where: { id: request.params.id },
        data: { passwordHash: hash },
      });

      return reply.send({
        success: true,
        data: { password_temporal: tempPassword },
        message: "Contraseña reseteada. Comparta esta contraseña con el usuario.",
        timestamp: new Date(),
      });
    }
  );

  // ============================================================================
  // CONSULTORIOS
  // ============================================================================

  /**
   * GET /api/admin/consultorios
   */
  fastify.get(
    "/consultorios",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const context = (request as any).requestCtx;
      const sedeId = (request.query as any).sede_id || context?.sedeId;

      if (!sedeAutorizada(request, sedeId)) return rechazarSedeAjena(reply);

      const consultorios = await prisma.consultorio.findMany({
        where: sedeId ? { sede_id: sedeId } : undefined,
        include: {
          usuario: { select: { id: true, nombre: true, email: true, estado: true } },
        },
        orderBy: { nombre: "asc" },
      });

      return reply.send({
        success: true,
        data: consultorios.map((c) => ({
          id: c.id,
          nombre: c.nombre,
          codigo: c.codigo,
          especialidad: c.especialidad,
          profesional: c.profesional,
          estado: c.estado,
          acepta_directo: c.acepta_directo,
          usuario: c.usuario || null,
        })),
        timestamp: new Date(),
      });
    }
  );

  /**
   * POST /api/admin/consultorios
   * Crear consultorio
   */
  fastify.post<{ Body: any }>(
    "/consultorios",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const context = (request as any).requestCtx;
      const { nombre, especialidad, sede_id } = request.body as any;
      const sedeId = sede_id || context?.sedeId;

      if (!nombre || !sedeId) {
        return reply.code(400).send({
          success: false,
          error: { message: "Faltan campos: nombre, sede_id" },
        });
      }

      if (!sedeAutorizada(request, sedeId)) return rechazarSedeAjena(reply);

      // Auto-generar código único
      const count = await prisma.consultorio.count({ where: { sede_id: sedeId } });
      const codigo = `C${String(count + 1).padStart(2, "0")}`;

      const consultorio = await prisma.consultorio.create({
        data: {
          sede_id: sedeId,
          codigo,
          nombre,
          especialidad: especialidad || null,
          estado: "ACTIVO",
          acepta_directo: false,
        },
      });

      return reply.code(201).send({
        success: true,
        data: { id: consultorio.id, nombre: consultorio.nombre, codigo: consultorio.codigo },
        timestamp: new Date(),
      });
    }
  );

  /**
   * PATCH /api/admin/consultorios/:id/asignar
   */
  fastify.patch<{ Params: { id: string }; Body: { usuario_id: string | null } }>(
    "/consultorios/:id/asignar",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const { usuario_id } = request.body as any;

      const consultorioExistente = await prisma.consultorio.findUnique({
        where: { id: request.params.id },
        select: { sede_id: true },
      });
      if (!consultorioExistente) {
        return reply.code(404).send({
          success: false,
          error: { message: "Consultorio no encontrado" },
          timestamp: new Date(),
        });
      }
      if (!sedeAutorizada(request, consultorioExistente.sede_id)) {
        return rechazarSedeAjena(reply);
      }

      // El médico asignado debe pertenecer a la sede del consultorio
      if (usuario_id) {
        const medico = await prisma.usuario.findUnique({
          where: { id: usuario_id },
          include: { sedeRoles: { select: { sede_id: true } } },
        });
        if (!medico || !medico.sedeRoles.some((sr) => sr.sede_id === consultorioExistente.sede_id)) {
          return reply.code(400).send({
            success: false,
            error: { message: "El médico seleccionado no pertenece a esta sede" },
            timestamp: new Date(),
          });
        }
      }

      const consultorio = await prisma.consultorio.update({
        where: { id: request.params.id },
        data: { usuario_id: usuario_id || null },
        include: {
          usuario: { select: { id: true, nombre: true, email: true } },
        },
      });

      return reply.send({
        success: true,
        data: { id: consultorio.id, nombre: consultorio.nombre, usuario: consultorio.usuario },
        message: usuario_id ? "Médico asignado al consultorio" : "Consultorio desasignado",
        timestamp: new Date(),
      });
    }
  );

  /**
   * PATCH /api/admin/consultorios/:id/estado
   * Activar/desactivar consultorio
   */
  fastify.patch<{ Params: { id: string }; Body: { estado: string } }>(
    "/consultorios/:id/estado",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const { estado } = request.body as any;
      if (!["ACTIVO", "PAUSADO", "CERRADO"].includes(estado)) {
        return reply.code(400).send({
          success: false,
          error: { message: "Estado inválido" },
        });
      }

      const consultorioExistente = await prisma.consultorio.findUnique({
        where: { id: request.params.id },
        select: { sede_id: true },
      });
      if (!consultorioExistente) {
        return reply.code(404).send({
          success: false,
          error: { message: "Consultorio no encontrado" },
          timestamp: new Date(),
        });
      }
      if (!sedeAutorizada(request, consultorioExistente.sede_id)) {
        return rechazarSedeAjena(reply);
      }

      const consultorio = await prisma.consultorio.update({
        where: { id: request.params.id },
        data: { estado: estado as any },
      });

      return reply.send({
        success: true,
        data: { id: consultorio.id, estado: consultorio.estado },
        timestamp: new Date(),
      });
    }
  );

  /**
   * DELETE /api/admin/consultorios/:id
   */
  fastify.delete<{ Params: { id: string } }>(
    "/consultorios/:id",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      // Verificar que no tenga turno activo
      const consultorio = await prisma.consultorio.findUnique({
        where: { id: request.params.id },
        select: { turno_actual_id: true, nombre: true, sede_id: true },
      });

      if (!consultorio) {
        return reply.code(404).send({
          success: false,
          error: { message: "Consultorio no encontrado" },
        });
      }

      if (!sedeAutorizada(request, consultorio.sede_id)) {
        return rechazarSedeAjena(reply);
      }

      if (consultorio.turno_actual_id) {
        return reply.code(400).send({
          success: false,
          error: { message: "No se puede eliminar un consultorio con turno activo" },
        });
      }

      // Verificación de turnos activos + limpieza de FK + borrado, de forma ATÓMICA
      // para evitar que una derivación concurrente deje un turno apuntando a un
      // consultorio recién eliminado.
      try {
        await prisma.$transaction(async (tx) => {
          const turnosActivos = await tx.turno.count({
            where: {
              consultorio_id: request.params.id,
              estado: { notIn: ["COMPLETADO", "CANCELADO", "NO_SHOW", "DEVUELTO_ADMISIONES"] },
            },
          });
          if (turnosActivos > 0) {
            const e: any = new Error("CONSULTORIO_CON_TURNOS_ACTIVOS");
            e.statusCode = 400;
            e.publicMessage = "Hay pacientes activos en este consultorio. Espere a que terminen.";
            throw e;
          }
          await tx.turno.updateMany({
            where: { consultorio_id: request.params.id },
            data: { consultorio_id: null },
          });
          await tx.consultorio.delete({ where: { id: request.params.id } });
        });
      } catch (e: any) {
        if (e?.statusCode === 400) {
          return reply.code(400).send({
            success: false,
            error: { message: e.publicMessage },
            timestamp: new Date(),
          });
        }
        throw e;
      }

      return reply.send({ success: true, message: "Consultorio eliminado", timestamp: new Date() });
    }
  );

  // ============================================================================
  // MÓDULOS DE ADMISIONES
  // ============================================================================

  /**
   * GET /api/admin/modulos
   */
  fastify.get(
    "/modulos",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const context = (request as any).requestCtx;
      const sedeId = (request.query as any).sede_id || context?.sedeId;

      if (!sedeAutorizada(request, sedeId)) return rechazarSedeAjena(reply);

      const modulos = await prisma.moduloAdmision.findMany({
        where: sedeId ? { sede_id: sedeId } : undefined,
        orderBy: { numero: "asc" },
      });

      return reply.send({ success: true, data: modulos, timestamp: new Date() });
    }
  );

  /**
   * POST /api/admin/modulos
   * Crear módulo — auto-numera (Módulo 1, 2, 3...)
   */
  fastify.post<{ Body: any }>(
    "/modulos",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const context = (request as any).requestCtx;
      const sede_id = (request.body as any).sede_id || context?.sedeId;

      if (!sede_id) {
        return reply.code(400).send({
          success: false,
          error: { message: "Se requiere sede_id" },
        });
      }

      if (!sedeAutorizada(request, sede_id)) return rechazarSedeAjena(reply);

      // Calcular siguiente número
      const ultimo = await prisma.moduloAdmision.findFirst({
        where: { sede_id },
        orderBy: { numero: "desc" },
      });

      const numero = (ultimo?.numero || 0) + 1;
      const nombre = `Módulo ${numero}`;

      const modulo = await prisma.moduloAdmision.create({
        data: {
          sede_id,
          numero,
          nombre,
          estado: "ACTIVO",
        },
      });

      return reply.code(201).send({
        success: true,
        data: { id: modulo.id, numero: modulo.numero, nombre: modulo.nombre },
        timestamp: new Date(),
      });
    }
  );

  /**
   * PATCH /api/admin/modulos/:id/estado
   * Activar / Pausar módulo
   */
  fastify.patch<{ Params: { id: string }; Body: { estado: string } }>(
    "/modulos/:id/estado",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const { estado } = request.body as any;
      if (!["ACTIVO", "PAUSADO", "CERRADO"].includes(estado)) {
        return reply.code(400).send({
          success: false,
          error: { message: "Estado inválido" },
        });
      }

      const moduloExistente = await prisma.moduloAdmision.findUnique({
        where: { id: request.params.id },
        select: { sede_id: true },
      });
      if (!moduloExistente) {
        return reply.code(404).send({
          success: false,
          error: { message: "Módulo no encontrado" },
          timestamp: new Date(),
        });
      }
      if (!sedeAutorizada(request, moduloExistente.sede_id)) {
        return rechazarSedeAjena(reply);
      }

      const modulo = await prisma.moduloAdmision.update({
        where: { id: request.params.id },
        data: {
          estado: estado as any,
          pausado_desde: estado === "PAUSADO" ? new Date() : null,
        },
      });

      return reply.send({ success: true, data: modulo, timestamp: new Date() });
    }
  );

  /**
   * DELETE /api/admin/modulos/:id
   */
  fastify.delete<{ Params: { id: string } }>(
    "/modulos/:id",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const modulo = await prisma.moduloAdmision.findUnique({
        where: { id: request.params.id },
        select: { turno_actual_id: true, nombre: true, sede_id: true },
      });

      if (!modulo) {
        return reply.code(404).send({
          success: false,
          error: { message: "Módulo no encontrado" },
        });
      }

      if (!sedeAutorizada(request, modulo.sede_id)) {
        return rechazarSedeAjena(reply);
      }

      if (modulo.turno_actual_id) {
        return reply.code(400).send({
          success: false,
          error: { message: "No se puede eliminar un módulo con turno activo" },
        });
      }

      // Verificación de turnos activos + limpieza de FK + borrado, de forma ATÓMICA
      try {
        await prisma.$transaction(async (tx) => {
          const turnosActivosModulo = await tx.turno.count({
            where: {
              modulo_id: request.params.id,
              estado: { notIn: ["COMPLETADO", "CANCELADO", "NO_SHOW"] },
            },
          });
          if (turnosActivosModulo > 0) {
            const e: any = new Error("MODULO_CON_TURNOS_ACTIVOS");
            e.statusCode = 400;
            e.publicMessage = "Hay turnos activos en este módulo. Espere a que terminen.";
            throw e;
          }
          await tx.turno.updateMany({
            where: { modulo_id: request.params.id },
            data: { modulo_id: null },
          });
          await tx.moduloAdmision.delete({ where: { id: request.params.id } });
        });
      } catch (e: any) {
        if (e?.statusCode === 400) {
          return reply.code(400).send({
            success: false,
            error: { message: e.publicMessage },
            timestamp: new Date(),
          });
        }
        throw e;
      }

      return reply.send({ success: true, message: "Módulo eliminado", timestamp: new Date() });
    }
  );

  // ============================================================================
  // HISTORIAL — obtener y borrar turnos
  // ============================================================================

  /**
   * GET /api/admin/historial/:sedeId
   * Obtener historial completo de turnos (últimos 31 días) — COORDINADOR y SUPERADMIN
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/historial/:sedeId",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      // Limpiar turnos con más de 31 días (silencioso, no bloquea la respuesta)
      const hace31dias = new Date();
      hace31dias.setDate(hace31dias.getDate() - 31);
      hace31dias.setHours(0, 0, 0, 0);
      prisma.turno.deleteMany({
        where: {
          sede_id: request.params.sedeId,
          estado: { in: ["COMPLETADO", "REGISTRADO", "CANCELADO", "NO_SHOW"] },
          creado_en: { lt: hace31dias },
        },
      }).catch(() => { /* ignorar errores de limpieza */ });

      // Traer todos los turnos de los últimos 31 días
      const turnos = await prisma.turno.findMany({
        where: {
          sede_id: request.params.sedeId,
          creado_en: { gte: hace31dias },
        },
        include: {
          paciente: { select: { nombre_completo: true, tipo_documento: true, numero_documento: true } },
          consultorio: { select: { nombre: true } },
          modulo: { select: { nombre: true, numero: true } },
        },
        orderBy: { creado_en: "desc" },
        take: 2000,
      });

      const data = turnos.map((t) => ({
        id: t.id,
        codigo_turno: t.codigo_turno,
        estado: t.estado,
        tipo_servicio: t.tipo_servicio,
        es_prioritario: t.es_prioritario,
        paciente: {
          nombre: t.paciente.nombre_completo,
          documento: `${t.paciente.tipo_documento} ${t.paciente.numero_documento}`,
        },
        destino: t.consultorio?.nombre || t.modulo?.nombre || null,
        observaciones: t.observaciones,
        creado_en: t.creado_en,
        tiempo_espera_min: t.tiempo_inicio_atencion
          ? Math.floor((t.tiempo_inicio_atencion.getTime() - t.creado_en.getTime()) / 60000)
          : null,
        tiempo_atencion_min:
          t.tiempo_inicio_atencion && t.tiempo_fin_atencion
            ? Math.floor((t.tiempo_fin_atencion.getTime() - t.tiempo_inicio_atencion.getTime()) / 60000)
            : null,
      }));

      return reply.send({ success: true, data, timestamp: new Date() });
    }
  );

  /**
   * DELETE /api/admin/historial/:sedeId
   * Borrar historial de turnos completados/cancelados — COORDINADOR y SUPERADMIN
   */
  fastify.delete<{ Params: { sedeId: string } }>(
    "/historial/:sedeId",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      // Solo el SUPERADMIN puede borrar el historial (el coordinador solo lo consulta)
      verificarSuperAdmin(rol);

      const { count } = await prisma.turno.deleteMany({
        where: {
          sede_id: request.params.sedeId,
          estado: { in: ["COMPLETADO", "REGISTRADO", "CANCELADO", "NO_SHOW"] },
        },
      });

      return reply.send({
        success: true,
        message: `Se eliminaron ${count} turnos del historial`,
        data: { eliminados: count },
        timestamp: new Date(),
      });
    }
  );

  /**
   * GET /api/admin/turnos-hoy/:sedeId
   * Turnos del día actual (00:00 – 23:59) — COORDINADOR y SUPERADMIN
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/turnos-hoy/:sedeId",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarCoordinadorOSuperAdmin(rol);

      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const manana = new Date(hoy);
      manana.setDate(manana.getDate() + 1);

      const turnos = await prisma.turno.findMany({
        where: {
          sede_id: request.params.sedeId,
          creado_en: { gte: hoy, lt: manana },
        },
        include: {
          paciente: { select: { nombre_completo: true, tipo_documento: true, numero_documento: true } },
          consultorio: { select: { nombre: true } },
          modulo: { select: { nombre: true, numero: true } },
        },
        orderBy: { creado_en: "asc" },
        take: 500,
      });

      const data = turnos.map((t) => ({
        id: t.id,
        codigo_turno: t.codigo_turno,
        estado: t.estado,
        tipo_servicio: t.tipo_servicio,
        es_prioritario: t.es_prioritario,
        paciente: {
          nombre: t.paciente.nombre_completo,
          documento: `${t.paciente.tipo_documento} ${t.paciente.numero_documento}`,
        },
        destino: t.consultorio?.nombre || t.modulo?.nombre || null,
        observaciones: t.observaciones,
        creado_en: t.creado_en,
        tiempo_espera_min: t.tiempo_inicio_atencion
          ? Math.floor((t.tiempo_inicio_atencion.getTime() - t.creado_en.getTime()) / 60000)
          : null,
        tiempo_atencion_min:
          t.tiempo_inicio_atencion && t.tiempo_fin_atencion
            ? Math.floor((t.tiempo_fin_atencion.getTime() - t.tiempo_inicio_atencion.getTime()) / 60000)
            : null,
      }));

      return reply.send({ success: true, data, timestamp: new Date() });
    }
  );

  // ============================================================================
  // ANALÍTICAS — solo SUPERADMIN
  // ============================================================================

  /**
   * GET /api/admin/analiticas/:sedeId
   * Analíticas de rendimiento — solo SUPERADMIN
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/analiticas/:sedeId",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const rol = getRol(request);
      verificarSuperAdmin(rol);

      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const manana = new Date(hoy);
      manana.setDate(manana.getDate() + 1);
      const hace30dias = new Date();
      hace30dias.setDate(hace30dias.getDate() - 30);

      // Turnos del día con tiempos
      const turnosHoy = await prisma.turno.findMany({
        where: {
          sede_id: request.params.sedeId,
          creado_en: { gte: hoy, lt: manana },
        },
        include: {
          paciente: { select: { nombre_completo: true } },
          consultorio: { select: { nombre: true, especialidad: true } },
          modulo: { select: { nombre: true, numero: true } },
        },
      });

      // Rendimiento por consultorio (último mes)
      const turnosMes = await prisma.turno.findMany({
        where: {
          sede_id: request.params.sedeId,
          estado: "COMPLETADO",
          creado_en: { gte: hace30dias },
          tiempo_inicio_atencion: { not: null },
          tiempo_fin_atencion: { not: null },
          consultorio_id: { not: null },
        },
        select: {
          consultorio_id: true,
          consultorio: { select: { nombre: true } },
          tiempo_inicio_atencion: true,
          tiempo_fin_atencion: true,
        },
      });

      // Agrupar por consultorio
      const porConsultorio: Record<string, { nombre: string; tiempos: number[]; total: number }> = {};
      for (const t of turnosMes) {
        if (!t.consultorio_id) continue;
        const key = t.consultorio_id;
        if (!porConsultorio[key]) {
          porConsultorio[key] = { nombre: t.consultorio?.nombre || key, tiempos: [], total: 0 };
        }
        const duracion =
          (t.tiempo_fin_atencion!.getTime() - t.tiempo_inicio_atencion!.getTime()) / 60000;
        porConsultorio[key].tiempos.push(duracion);
        porConsultorio[key].total++;
      }

      const consultorios = Object.entries(porConsultorio).map(([id, c]) => {
        const sorted = [...c.tiempos].sort((a, b) => a - b);
        const promedio = c.tiempos.length > 0 ? Math.ceil(c.tiempos.reduce((a, b) => a + b, 0) / c.tiempos.length) : 0;
        const maximo = c.tiempos.length > 0 ? Math.ceil(Math.max(...c.tiempos)) : 0;
        return {
          consultorio_id: id,
          nombre: c.nombre,
          total_turnos: c.total,
          completados: c.total,
          tiempo_promedio: promedio,
          tiempo_maximo: maximo,
        };
      });

      // Stats generales del día
      const totalHoy = turnosHoy.length;
      const completadosHoy = turnosHoy.filter((t) => t.estado === "COMPLETADO").length;
      const noShowsHoy = turnosHoy.filter((t) => t.estado === "NO_SHOW").length;
      const enEsperaHoy = turnosHoy.filter((t) => t.estado === "EN_ESPERA").length;
      const tasaNoShow = totalHoy > 0 ? Math.round((noShowsHoy / totalHoy) * 100) : 0;

      // Tiempo promedio global (últimos 30 días)
      const tiempoPromedioGlobal =
        turnosMes.length > 0
          ? Math.ceil(
              turnosMes
                .map((t) => (t.tiempo_fin_atencion!.getTime() - t.tiempo_inicio_atencion!.getTime()) / 60000)
                .reduce((a, b) => a + b, 0) / turnosMes.length
            )
          : 0;

      // Desglose por día (últimos 7 días para la gráfica)
      const hace7dias = new Date();
      hace7dias.setDate(hace7dias.getDate() - 6);
      hace7dias.setHours(0, 0, 0, 0);
      const turnosRecientes = await prisma.turno.findMany({
        where: { sede_id: request.params.sedeId, creado_en: { gte: hace7dias } },
        select: { creado_en: true, estado: true },
      });
      const porDia: Record<string, { total: number; completados: number }> = {};
      for (const t of turnosRecientes) {
        const fecha = t.creado_en.toISOString().slice(0, 10);
        if (!porDia[fecha]) porDia[fecha] = { total: 0, completados: 0 };
        porDia[fecha].total++;
        if (t.estado === "COMPLETADO") porDia[fecha].completados++;
      }
      const por_dia = Object.entries(porDia)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([fecha, v]) => ({ fecha, total: v.total, completados: v.completados }));

      // Análisis de trabajadores (admisiones) del mes
      const turnosMesAdmisiones = await prisma.turno.findMany({
        where: {
          sede_id: request.params.sedeId,
          estado: { in: ["COMPLETADO", "EN_ADMISIONES"] },
          creado_en: { gte: hace30dias },
          modulo_id: { not: null },
        },
        select: {
          modulo: { select: { nombre: true } },
          tiempo_inicio_atencion: true,
          tiempo_fin_atencion: true,
          creado_en: true,
          estado: true,
        },
      });
      const porModulo: Record<string, { nombre: string; atendidos: number; tiempos: number[] }> = {};
      for (const t of turnosMesAdmisiones) {
        if (!t.modulo) continue;
        const key = t.modulo.nombre;
        if (!porModulo[key]) porModulo[key] = { nombre: key, atendidos: 0, tiempos: [] };
        if (t.estado === "COMPLETADO") porModulo[key].atendidos++;
        if (t.tiempo_inicio_atencion && t.tiempo_fin_atencion) {
          porModulo[key].tiempos.push((t.tiempo_fin_atencion.getTime() - t.tiempo_inicio_atencion.getTime()) / 60000);
        }
      }
      const rendimiento_modulos = Object.values(porModulo).map((m) => ({
        nombre: m.nombre,
        atendidos: m.atendidos,
        tiempo_promedio: m.tiempos.length > 0 ? Math.ceil(m.tiempos.reduce((a, b) => a + b, 0) / m.tiempos.length) : 0,
      }));

      return reply.send({
        success: true,
        data: {
          total_turnos: totalHoy,
          completados: completadosHoy,
          no_shows: noShowsHoy,
          en_espera: enEsperaHoy,
          tasa_no_show: tasaNoShow,
          tiempo_promedio_global: tiempoPromedioGlobal,
          consultorios,
          por_dia,
          rendimiento_modulos,
          periodo: "Últimos 30 días",
        },
        timestamp: new Date(),
      });
    }
  );
}
