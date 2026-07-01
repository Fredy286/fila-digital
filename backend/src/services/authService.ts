// backend/src/services/authService.ts
// Servicio de autenticación y gestión de JWT

import bcrypt from "bcryptjs";
import { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma";
import { JWTPayload, LoginResponse, UnauthorizedError, UsuarioDTO } from "../types";
import { LoginInput } from "../schemas/validation";

const SALT_ROUNDS = 10;
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION = 15 * 60 * 1000; // 15 minutos

// ============================================================================
// AUTH SERVICE
// ============================================================================

export class AuthService {
  /**
   * Hashear contraseña
   */
  static async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, SALT_ROUNDS);
  }

  /**
   * Verificar contraseña
   */
  static async verifyPassword(
    password: string,
    hash: string
  ): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  /**
   * Login de usuario
   * Retorna access token y refresh token
   */
  static async login(
    datos: LoginInput,
    fastify: FastifyInstance
  ): Promise<LoginResponse> {
    // Buscar usuario por email
    const usuario = await prisma.usuario.findUnique({
      where: { email: datos.email },
      include: {
        sedeRoles: {
          where: { activo: true },
          include: {
            sede: true,
            rol: true,
          },
        },
      },
    });

    if (!usuario) {
      throw new UnauthorizedError("Email o contraseña incorrecta");
    }

    // Verificar que el usuario está activo
    if (usuario.estado !== "ACTIVO") {
      throw new UnauthorizedError(
        `Usuario ${usuario.estado === "SUSPENDIDO" ? "suspendido" : "inactivo"}`
      );
    }

    // Verificar bloqueo por intentos fallidos
    if (usuario.bloqueado && usuario.bloqueado_hasta) {
      const ahora = new Date();
      if (ahora < usuario.bloqueado_hasta) {
        const minutosRestantes = Math.ceil(
          (usuario.bloqueado_hasta.getTime() - ahora.getTime()) / 60000
        );
        throw new UnauthorizedError(
          `Usuario bloqueado. Intente en ${minutosRestantes} minutos`
        );
      } else {
        // Desbloquear
        await prisma.usuario.update({
          where: { id: usuario.id },
          data: {
            bloqueado: false,
            bloqueado_hasta: null,
            loginIntentos: 0,
          },
        });
      }
    }

    // Verificar contraseña
    const passwordValida = await this.verifyPassword(
      datos.password,
      usuario.passwordHash
    );

    if (!passwordValida) {
      // Incrementar intentos fallidos
      const nuevoIntentos = usuario.loginIntentos + 1;
      const update: any = { loginIntentos: nuevoIntentos };

      // Bloquear si excede intentos
      if (nuevoIntentos >= MAX_LOGIN_ATTEMPTS) {
        update.bloqueado = true;
        update.bloqueado_hasta = new Date(Date.now() + LOCKOUT_DURATION);
      }

      await prisma.usuario.update({
        where: { id: usuario.id },
        data: update,
      });

      throw new UnauthorizedError("Email o contraseña incorrecta");
    }

    // Resetear intentos fallidos
    await prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        loginIntentos: 0,
        bloqueado: false,
        bloqueado_hasta: null,
        ultimoLogin: new Date(),
      },
    });

    // Generar JWT tokens
    return this.generarTokens(usuario, fastify);
  }

  /**
   * Generar access token y refresh token
   */
  static async generarTokens(
    usuario: any,
    fastify: FastifyInstance
  ): Promise<LoginResponse> {
    // Construir payload
    const primeraSedeRol = usuario.sedeRoles[0];

    const payload: JWTPayload = {
      sub: usuario.id,
      email: usuario.email,
      nombre: usuario.nombre,
      sedeId: primeraSedeRol?.sede.id,
      rol: primeraSedeRol?.rol.nombre,
      permisos: Object.keys(primeraSedeRol?.rol.permisos || {}),
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 15 * 60, // 15 minutos
    };

    // Access token
    const accessToken = fastify.jwt.sign(payload, {
      expiresIn: process.env.JWT_ACCESS_TOKEN_EXPIRY || "900s",
    });

    // Refresh token (más largo, sin permisos)
    const refreshPayload: any = {
      sub: usuario.id,
      type: "refresh",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60, // 7 días
    };

    const refreshToken = fastify.jwt.sign(refreshPayload, {
      expiresIn: process.env.JWT_REFRESH_TOKEN_EXPIRY || "604800s",
    });

    // Construir DTO del usuario
    const usuarioDTO: UsuarioDTO = {
      id: usuario.id,
      nombre: usuario.nombre,
      apellido: usuario.apellido ?? undefined,
      email: usuario.email,
      estado: usuario.estado,
      sedeRoles: usuario.sedeRoles.map((sr: any) => ({
        sede: {
          id: sr.sede.id,
          nombre: sr.sede.nombre,
        },
        rol: {
          nombre: sr.rol.nombre,
          permisos: sr.rol.permisos as any,
        },
      })),
      creado_en: usuario.creado_en,
      ultimo_login: usuario.ultimoLogin ?? undefined,
    };

    return {
      accessToken,
      refreshToken,
      usuario: usuarioDTO,
    };
  }

  /**
   * Refresh token — generar nuevo access token usando refresh token
   */
  static async refreshToken(
    refreshToken: string,
    fastify: FastifyInstance
  ): Promise<{ accessToken: string; refreshToken: string }> {
    try {
      // Verificar refresh token
      const payload = fastify.jwt.verify(refreshToken) as any;

      if (payload.type !== "refresh") {
        throw new Error("Token inválido");
      }

      // Obtener usuario
      const usuario = await prisma.usuario.findUnique({
        where: { id: payload.sub },
        include: {
          sedeRoles: {
            where: { activo: true },
            include: {
              sede: true,
              rol: true,
            },
          },
        },
      });

      if (!usuario || usuario.estado !== "ACTIVO") {
        throw new UnauthorizedError("Usuario inválido");
      }

      // Generar nuevos tokens
      const primeraSedeRol = usuario.sedeRoles[0];

      const nuevoPayload: JWTPayload = {
        sub: usuario.id,
        email: usuario.email,
        nombre: usuario.nombre,
        sedeId: primeraSedeRol?.sede.id,
        rol: primeraSedeRol?.rol.nombre,
        permisos: Object.keys(primeraSedeRol?.rol.permisos || {}),
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 15 * 60,
      };

      const nuevoAccessToken = fastify.jwt.sign(nuevoPayload, {
        expiresIn: process.env.JWT_ACCESS_TOKEN_EXPIRY || "900s",
      });

      // Opcionalmente, rotar el refresh token también
      const nuevoRefreshPayload: any = {
        sub: usuario.id,
        type: "refresh",
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60,
      };

      const nuevoRefreshToken = fastify.jwt.sign(nuevoRefreshPayload, {
        expiresIn: process.env.JWT_REFRESH_TOKEN_EXPIRY || "604800s",
      });

      return {
        accessToken: nuevoAccessToken,
        refreshToken: nuevoRefreshToken,
      };
    } catch (error) {
      throw new UnauthorizedError(
        "Refresh token inválido o expirado"
      );
    }
  }

  /**
   * Logout — invalidar tokens (en este caso, es client-side)
   * En una implementación más compleja, podrías mantener una blacklist
   */
  static async logout(usuarioId: string): Promise<void> {
    // Actualizar último acceso
    await prisma.usuario.update({
      where: { id: usuarioId },
      data: {
        ultimoLogin: new Date(),
      },
    });
  }

  /**
   * Obtener usuario actual desde el token
   */
  static async obtenerUsuarioActual(usuarioId: string): Promise<UsuarioDTO> {
    const usuario = await prisma.usuario.findUnique({
      where: { id: usuarioId },
      include: {
        sedeRoles: {
          where: { activo: true },
          include: {
            sede: true,
            rol: true,
          },
        },
      },
    });

    if (!usuario) {
      throw new UnauthorizedError("Usuario no encontrado");
    }

    return {
      id: usuario.id,
      nombre: usuario.nombre,
      apellido: usuario.apellido ?? undefined,
      email: usuario.email,
      estado: usuario.estado,
      sedeRoles: usuario.sedeRoles.map((sr) => ({
        sede: {
          id: sr.sede.id,
          nombre: sr.sede.nombre,
        },
        rol: {
          nombre: sr.rol.nombre,
          permisos: sr.rol.permisos as any,
        },
      })),
      creado_en: usuario.creado_en,
      ultimo_login: usuario.ultimoLogin ?? undefined,
    };
  }

  /**
   * Cambiar contraseña
   */
  static async cambiarPassword(
    usuarioId: string,
    passwordActual: string,
    passwordNueva: string
  ): Promise<void> {
    const usuario = await prisma.usuario.findUnique({
      where: { id: usuarioId },
    });

    if (!usuario) {
      throw new UnauthorizedError("Usuario no encontrado");
    }

    // Verificar contraseña actual
    const passwordValida = await this.verifyPassword(
      passwordActual,
      usuario.passwordHash
    );

    if (!passwordValida) {
      throw new UnauthorizedError("Contraseña actual incorrecta");
    }

    // Verificar que la nueva contraseña es diferente
    if (passwordActual === passwordNueva) {
      throw new UnauthorizedError(
        "La nueva contraseña debe ser diferente a la actual"
      );
    }

    // Hashear y guardar
    const nuevoHash = await this.hashPassword(passwordNueva);

    await prisma.usuario.update({
      where: { id: usuarioId },
      data: {
        passwordHash: nuevoHash,
      },
    });
  }

  /**
   * Reset de contraseña (por admin)
   */
  static async resetPassword(usuarioId: string): Promise<string> {
    // Generar password temporal
    const passwordTemporal = this.generarPasswordTemporal();
    const hash = await this.hashPassword(passwordTemporal);

    await prisma.usuario.update({
      where: { id: usuarioId },
      data: {
        passwordHash: hash,
        loginIntentos: 0,
        bloqueado: false,
      },
    });

    return passwordTemporal;
  }

  /**
   * Generar contraseña temporal
   */
  private static generarPasswordTemporal(): string {
    const caracteres =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$";
    let password = "";

    // Asegurar que tenga al menos un carácter de cada tipo
    password += "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[
      Math.floor(Math.random() * 26)
    ];
    password += "abcdefghijklmnopqrstuvwxyz"[
      Math.floor(Math.random() * 26)
    ];
    password += "0123456789"[Math.floor(Math.random() * 10)];
    password += "!@#$"[Math.floor(Math.random() * 4)];

    // Completar a 12 caracteres
    for (let i = password.length; i < 12; i++) {
      password +=
        caracteres[Math.floor(Math.random() * caracteres.length)];
    }

    // Mezclar
    return password
      .split("")
      .sort(() => Math.random() - 0.5)
      .join("");
  }
}
