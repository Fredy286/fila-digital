// backend/src/routes/videos.ts
// Videos de anuncios para la pantalla TV — los sube el SUPERADMIN o el
// COORDINADOR de la sede; la TV los reproduce en bucle en una mini-pantalla.

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { prisma } from "../lib/prisma";
import { AuditLogService } from "../services/auditLogService";
import { requireSedeAccess, sedeAutorizada, rechazarSedeAjena } from "../middleware";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";

export const VIDEOS_DIR = path.join(process.cwd(), "uploads", "videos");

const MIMES_PERMITIDOS: Record<string, string> = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/ogg": ".ogv",
};

export async function videosRouter(fastify: FastifyInstance) {
  fs.mkdirSync(VIDEOS_DIR, { recursive: true });

  function esGestor(request: FastifyRequest): boolean {
    const rol = (request as any).requestCtx?.rol;
    return rol === "SUPERADMIN" || rol === "COORDINADOR_SEDE";
  }

  function rechazarRol(reply: FastifyReply) {
    return reply.code(403).send({
      success: false,
      error: { message: "Solo el coordinador de sede o el superadmin pueden gestionar los videos" },
      timestamp: new Date(),
    });
  }

  /**
   * GET /api/videos/tv/:token
   * Lista de reproducción para la pantalla TV (público, validado por token)
   */
  fastify.get<{ Params: { token: string } }>(
    "/tv/:token",
    async (request, reply) => {
      const sesion = await prisma.sesionTV.findUnique({
        where: { token: request.params.token },
      });
      const valida =
        !!sesion &&
        sesion.activo &&
        (!sesion.expira_en || sesion.expira_en >= new Date());
      if (!valida) {
        return reply.code(401).send({
          success: false,
          error: { code: "SESION_INVALIDA", message: "Token inválido o sesión expirada" },
          timestamp: new Date(),
        });
      }

      const videos = await prisma.videoTV.findMany({
        where: { sede_id: sesion!.sede_id },
        orderBy: { creado_en: "asc" },
      });

      return reply.send({
        success: true,
        data: videos.map((v) => ({
          id: v.id,
          titulo: v.titulo,
          url: `/uploads/videos/${v.archivo}`,
          mime: v.mime,
        })),
        timestamp: new Date(),
      });
    }
  );

  /**
   * GET /api/videos/:sedeId
   * Inventario de videos de la sede (coordinador / superadmin)
   */
  fastify.get<{ Params: { sedeId: string } }>(
    "/:sedeId",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      if (!esGestor(request)) return rechazarRol(reply);

      const videos = await prisma.videoTV.findMany({
        where: { sede_id: request.params.sedeId },
        orderBy: { creado_en: "desc" },
        include: { usuario: { select: { nombre: true } } },
      });

      return reply.send({
        success: true,
        data: videos.map((v) => ({
          id: v.id,
          titulo: v.titulo,
          url: `/uploads/videos/${v.archivo}`,
          mime: v.mime,
          tamano_mb: Math.round((v.tamano / (1024 * 1024)) * 10) / 10,
          subido_por: v.usuario?.nombre || null,
          creado_en: v.creado_en,
        })),
        timestamp: new Date(),
      });
    }
  );

  /**
   * POST /api/videos/:sedeId
   * Subir un video (multipart: campo de archivo + campo opcional "titulo")
   */
  fastify.post<{ Params: { sedeId: string } }>(
    "/:sedeId",
    { onRequest: [fastify.authenticate, requireSedeAccess] },
    async (request, reply) => {
      if (!esGestor(request)) return rechazarRol(reply);

      const data = await (request as any).file();
      if (!data) {
        return reply.code(400).send({
          success: false,
          error: { message: "Debe adjuntar un archivo de video" },
          timestamp: new Date(),
        });
      }

      const ext = MIMES_PERMITIDOS[data.mimetype];
      if (!ext) {
        return reply.code(400).send({
          success: false,
          error: { message: "Formato no soportado. Use MP4, WebM u OGG." },
          timestamp: new Date(),
        });
      }

      const archivo = `${crypto.randomBytes(16).toString("hex")}${ext}`;
      const destino = path.join(VIDEOS_DIR, archivo);
      await pipeline(data.file, fs.createWriteStream(destino));

      // @fastify/multipart trunca el stream al superar el límite configurado
      if ((data.file as any).truncated) {
        fs.unlink(destino, () => {});
        return reply.code(400).send({
          success: false,
          error: { message: "El video supera el tamaño máximo permitido (100 MB)" },
          timestamp: new Date(),
        });
      }

      const stats = fs.statSync(destino);
      const tituloCampo = (data.fields as any)?.titulo?.value;
      const titulo = (
        (typeof tituloCampo === "string" && tituloCampo.trim()) ||
        data.filename ||
        "Video sin título"
      ).slice(0, 120);

      const video = await prisma.videoTV.create({
        data: {
          sede_id: request.params.sedeId,
          titulo,
          archivo,
          mime: data.mimetype,
          tamano: stats.size,
          creado_por: request.user.sub,
        },
      });

      await AuditLogService.log({
        usuario_id: request.user.sub,
        sede_id: request.params.sedeId,
        accion: "VIDEO_TV_SUBIDO",
        entidad: "video_tv",
        entidad_id: video.id,
        ip_origen: request.ip,
        user_agent: request.headers["user-agent"],
        metodo_http: "POST",
        endpoint_api: "/api/videos/:sedeId",
        status_respuesta: 201,
        datos_despues: { titulo: video.titulo, tamano: video.tamano },
      });

      // Avisar a las TVs de la sede para que recarguen la lista
      const io = (fastify as any).io;
      io.to(`tv:${request.params.sedeId}`).emit("tv:videos_actualizados", {
        tipo: "tv:videos_actualizados",
        sedeId: request.params.sedeId,
        timestamp: new Date(),
        source: "backend",
      });

      return reply.code(201).send({
        success: true,
        data: {
          id: video.id,
          titulo: video.titulo,
          url: `/uploads/videos/${video.archivo}`,
          tamano_mb: Math.round((video.tamano / (1024 * 1024)) * 10) / 10,
        },
        message: "Video subido correctamente",
        timestamp: new Date(),
      });
    }
  );

  /**
   * DELETE /api/videos/:videoId
   * Eliminar un video del inventario (coordinador / superadmin de la sede)
   */
  fastify.delete<{ Params: { videoId: string } }>(
    "/:videoId",
    { onRequest: [fastify.authenticate] },
    async (request, reply) => {
      if (!esGestor(request)) return rechazarRol(reply);

      const video = await prisma.videoTV.findUnique({
        where: { id: request.params.videoId },
      });
      if (!video) {
        return reply.code(404).send({
          success: false,
          error: { message: "Video no encontrado" },
          timestamp: new Date(),
        });
      }
      if (!sedeAutorizada(request, video.sede_id)) {
        return rechazarSedeAjena(reply);
      }

      await prisma.videoTV.delete({ where: { id: video.id } });
      fs.unlink(path.join(VIDEOS_DIR, video.archivo), () => {
        /* si el archivo ya no existe, no es un error */
      });

      await AuditLogService.log({
        usuario_id: request.user.sub,
        sede_id: video.sede_id,
        accion: "VIDEO_TV_ELIMINADO",
        entidad: "video_tv",
        entidad_id: video.id,
        ip_origen: request.ip,
        user_agent: request.headers["user-agent"],
        metodo_http: "DELETE",
        endpoint_api: "/api/videos/:videoId",
        status_respuesta: 200,
        datos_despues: { titulo: video.titulo },
      });

      const io = (fastify as any).io;
      io.to(`tv:${video.sede_id}`).emit("tv:videos_actualizados", {
        tipo: "tv:videos_actualizados",
        sedeId: video.sede_id,
        timestamp: new Date(),
        source: "backend",
      });

      return reply.send({ success: true, message: "Video eliminado", timestamp: new Date() });
    }
  );
}
