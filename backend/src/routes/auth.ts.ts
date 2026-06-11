// backend/src/routes/auth.ts
// Rutas de autenticación

import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { AuthService } from "../services/authService";
import { loginSchema, refreshTokenSchema } from "../schemas/validation";
import { UnauthorizedError, ValidationError } from "../types";
import { AuditLogService } from "../services/auditLogService";

export async function authRouter(fastify: FastifyInstance) {
  /**
   * POST /api/auth/login
   * Autenticar usuario y obtener tokens JWT
   */
  fastify.post<{ Body: any }>(
    "/login",
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        // Validar entrada
        const datos = loginSchema.parse(request.body);

        // Login
        const resultado = await AuthService.login(datos, fastify);

        // Auditar
        await AuditLogService.log({
          usuario_id: resultado.usuario.id,
          accion: "LOGIN_EXITOSO",
          entidad: "usuario",
          entidad_id: resultado.usuario.id,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/auth/login",
          status_respuesta: 200,
          datos_despues: {
            email: resultado.usuario.email,
            rol: resultado.usuario.sedeRoles[0]?.rol.nombre,
          },
        });

        return reply.code(200).send({
          success: true,
          data: resultado,
          timestamp: new Date(),
        });
      } catch (error) {
        // Auditar fallo
        if (request.body?.email) {
          await AuditLogService.log({
            accion: "LOGIN_FALLIDO",
            entidad: "usuario",
            entidad_id: request.body.email,
            ip_origen: request.ip,
            user_agent: request.headers["user-agent"],
            metodo_http: "POST",
            endpoint_api: "/api/auth/login",
            status_respuesta: 401,
            datos_despues: {
              razon:
                error instanceof Error ? error.message : "Error desconocido",
            },
          });
        }

        throw error;
      }
    }
  );

  /**
   * POST /api/auth/refresh
   * Obtener nuevo access token usando refresh token
   */
  fastify.post<{ Body: any }>(
    "/refresh",
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const datos = refreshTokenSchema.parse(request.body);
        const resultado = await AuthService.refreshToken(
          datos.refreshToken,
          fastify
        );

        return reply.code(200).send({
          success: true,
          data: {
            accessToken: resultado.accessToken,
            refreshToken: resultado.refreshToken,
          },
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/auth/logout
   * Logout del usuario (invalida sesión)
   */
  fastify.post<{}>(
    "/logout",
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const usuarioId = request.user.sub;

        await AuthService.logout(usuarioId);

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          accion: "LOGOUT",
          entidad: "usuario",
          entidad_id: usuarioId,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/auth/logout",
          status_respuesta: 200,
        });

        return reply.code(200).send({
          success: true,
          message: "Sesión cerrada",
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * GET /api/auth/me
   * Obtener usuario actual
   */
  fastify.get<{}>(
    "/me",
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const usuarioId = request.user.sub;
        const usuario = await AuthService.obtenerUsuarioActual(usuarioId);

        return reply.code(200).send({
          success: true,
          data: usuario,
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );

  /**
   * POST /api/auth/cambiar-password
   * Cambiar contraseña del usuario actual
   */
  fastify.post<{ Body: any }>(
    "/cambiar-password",
    { onRequest: [fastify.authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const usuarioId = request.user.sub;
        const { password_actual, password_nueva } = request.body;

        if (!password_actual || !password_nueva) {
          throw new ValidationError("Contraseñas requeridas");
        }

        await AuthService.cambiarPassword(
          usuarioId,
          password_actual,
          password_nueva
        );

        // Auditar
        await AuditLogService.log({
          usuario_id: usuarioId,
          accion: "CAMBIO_PASSWORD",
          entidad: "usuario",
          entidad_id: usuarioId,
          ip_origen: request.ip,
          user_agent: request.headers["user-agent"],
          metodo_http: "POST",
          endpoint_api: "/api/auth/cambiar-password",
          status_respuesta: 200,
        });

        return reply.code(200).send({
          success: true,
          message: "Contraseña actualizada",
          timestamp: new Date(),
        });
      } catch (error) {
        throw error;
      }
    }
  );
}
