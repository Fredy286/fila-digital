// backend/src/routes/admin.ts
// Rutas de administración de usuarios

import { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import bcrypt from "bcryptjs";

export async function adminRouter(fastify: FastifyInstance) {
  // Solo SUPERADMIN y COORDINADOR_SEDE pueden usar estas rutas
  function verificarPermiso(rol: string) {
    if (rol !== "SUPERADMIN" && rol !== "COORDINADOR_SEDE") {
      throw new Error("No tiene permiso para esta acción");
    }
  }

  /**
   * GET /api/admin/usuarios
   * Listar usuarios de la sede
   */
  fastify.get(
    "/usuarios",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const context = (request as any).requestCtx;
      verificarPermiso(context?.rol);

      const sedeId = (request.query as any).sede_id || context?.sedeId;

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
      });

      const data = usuarios.map((u) => ({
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
   * PATCH /api/admin/usuarios/:id/activar
   * Activar usuario
   */
  fastify.patch<{ Params: { id: string } }>(
    "/usuarios/:id/activar",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const context = (request as any).requestCtx;
      verificarPermiso(context?.rol);

      await prisma.usuario.update({
        where: { id: request.params.id },
        data: { estado: "ACTIVO" },
      });

      return reply.send({ success: true, message: "Usuario activado", timestamp: new Date() });
    }
  );

  /**
   * PATCH /api/admin/usuarios/:id/desactivar
   * Desactivar usuario
   */
  fastify.patch<{ Params: { id: string } }>(
    "/usuarios/:id/desactivar",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const context = (request as any).requestCtx;
      verificarPermiso(context?.rol);

      await prisma.usuario.update({
        where: { id: request.params.id },
        data: { estado: "INACTIVO" },
      });

      return reply.send({ success: true, message: "Usuario desactivado", timestamp: new Date() });
    }
  );

  /**
   * POST /api/admin/usuarios/:id/reset-password
   * Resetear contraseña a una temporal
   */
  fastify.post<{ Params: { id: string } }>(
    "/usuarios/:id/reset-password",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const context = (request as any).requestCtx;
      verificarPermiso(context?.rol);

      const tempPassword = "Famisanar" + Math.floor(1000 + Math.random() * 9000) + "!";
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

  /**
   * GET /api/admin/consultorios
   * Listar consultorios de la sede con su médico asignado
   */
  fastify.get(
    "/consultorios",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const context = (request as any).requestCtx;
      verificarPermiso(context?.rol);

      const sedeId = (request.query as any).sede_id || context?.sedeId;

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
          especialidad: c.especialidad,
          activo: c.activo,
          usuario: c.usuario || null,
        })),
        timestamp: new Date(),
      });
    }
  );

  /**
   * PATCH /api/admin/consultorios/:id/asignar
   * Asignar o desasignar médico de un consultorio
   */
  fastify.patch<{ Params: { id: string }; Body: { usuario_id: string | null } }>(
    "/consultorios/:id/asignar",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const context = (request as any).requestCtx;
      verificarPermiso(context?.rol);

      const { usuario_id } = request.body as any;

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
   * POST /api/admin/usuarios
   * Crear nuevo usuario
   */
  fastify.post<{ Body: any }>(
    "/usuarios",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      const context = (request as any).requestCtx;
      verificarPermiso(context?.rol);

      const { nombre, email, password, rol_nombre, sede_id } = request.body as any;

      if (!nombre || !email || !password || !rol_nombre || !sede_id) {
        return reply.code(400).send({
          success: false,
          error: { message: "Faltan campos obligatorios: nombre, email, password, rol_nombre, sede_id" },
        });
      }

      const existing = await prisma.usuario.findUnique({ where: { email } });
      if (existing) {
        return reply.code(409).send({
          success: false,
          error: { message: "Ya existe un usuario con ese correo" },
        });
      }

      const rol = await prisma.rol.findFirst({ where: { nombre: rol_nombre } });
      if (!rol) {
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
            create: {
              sede_id,
              rol_id: rol.id,
              activo: true,
            },
          },
        },
        include: {
          sedeRoles: {
            include: {
              rol: { select: { nombre: true } },
              sede: { select: { nombre: true } },
            },
          },
        },
      });

      return reply.code(201).send({
        success: true,
        data: {
          id: usuario.id,
          nombre: usuario.nombre,
          email: usuario.email,
          estado: usuario.estado,
        },
        timestamp: new Date(),
      });
    }
  );
}
