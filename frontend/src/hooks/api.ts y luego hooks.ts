// frontend/src/lib/api.ts
// Cliente HTTP para consumir API backend

import axios, { AxiosInstance, AxiosError } from "axios";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

class ApiClient {
  private client: AxiosInstance;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;

  constructor() {
    this.client = axios.create({
      baseURL: API_URL,
      timeout: 10000,
      headers: {
        "Content-Type": "application/json",
      },
    });

    // Cargar tokens del localStorage
    this.loadTokens();

    // Interceptor para agregar token en requests
    this.client.interceptors.request.use((config) => {
      if (this.accessToken) {
        config.headers.Authorization = `Bearer ${this.accessToken}`;
      }
      return config;
    });

    // Interceptor para manejar respuestas
    this.client.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        const originalRequest = error.config as any;

        // Si es 401 y no es un retry, intentar refrescar
        if (error.response?.status === 401 && !originalRequest._retry) {
          originalRequest._retry = true;

          try {
            await this.refreshAccessToken();
            originalRequest.headers.Authorization = `Bearer ${this.accessToken}`;
            return this.client(originalRequest);
          } catch {
            this.logout();
            return Promise.reject(error);
          }
        }

        return Promise.reject(error);
      }
    );
  }

  private loadTokens() {
    if (typeof window !== "undefined") {
      this.accessToken = localStorage.getItem("accessToken");
      this.refreshToken = localStorage.getItem("refreshToken");
    }
  }

  private saveTokens(accessToken: string, refreshToken: string) {
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
    localStorage.setItem("accessToken", accessToken);
    localStorage.setItem("refreshToken", refreshToken);
  }

  private async refreshAccessToken() {
    if (!this.refreshToken) {
      throw new Error("No refresh token");
    }

    const response = await this.client.post("/auth/refresh", {
      refreshToken: this.refreshToken,
    });

    const { accessToken, refreshToken } = response.data.data;
    this.saveTokens(accessToken, refreshToken);
  }

  async login(email: string, password: string) {
    const response = await this.client.post("/auth/login", { email, password });
    const { accessToken, refreshToken } = response.data.data;
    this.saveTokens(accessToken, refreshToken);
    return response.data.data;
  }

  async logout() {
    try {
      await this.client.post("/auth/logout");
    } catch {
      // Ignorar error
    }
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
    this.accessToken = null;
    this.refreshToken = null;
  }

  async crearTurno(sedeId: string, datos: any) {
    return this.client.post(`/turnos?sede_id=${sedeId}`, datos);
  }

  async obtenerTurno(id: string) {
    return this.client.get(`/turnos/${id}`);
  }

  async obtenerTurnoPorCodigo(sedeId: string, codigo: string) {
    return this.client.get(`/turnos/codigo/${codigo}?sede_id=${sedeId}`);
  }

  async obtenerColaAdmisiones(sedeId: string, moduloId?: string) {
    const url = moduloId
      ? `/admisiones/${sedeId}/cola?modulo_id=${moduloId}`
      : `/admisiones/${sedeId}/cola`;
    return this.client.get(url);
  }

  async cambiarEstadoTurno(id: string, nuevoEstado: any) {
    return this.client.patch(`/turnos/${id}/estado`, nuevoEstado);
  }

  async derivarTurno(id: string, consultorioId: string) {
    return this.client.post(`/turnos/${id}/derivar`, { consultorio_id: consultorioId });
  }

  async obtenerPendientesConsultorio(sedeId: string) {
    return this.client.get(`/consultorios/${sedeId}/pendientes`);
  }

  async obtenerKPI(sedeId: string) {
    return this.client.get(`/admisiones/${sedeId}/kpi`);
  }

  isAuthenticated() {
    return !!this.accessToken;
  }

  getAccessToken() {
    return this.accessToken;
  }
}

export const apiClient = new ApiClient();

// frontend/src/hooks/useAuth.ts
// Hook para autenticación

import { create } from "zustand";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api";

interface Usuario {
  id: string;
  email: string;
  nombre: string;
  rol: string;
}

interface AuthStore {
  usuario: Usuario | null;
  cargando: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  verificarAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthStore>((set) => ({
  usuario: null,
  cargando: false,
  error: null,

  login: async (email: string, password: string) => {
    set({ cargando: true, error: null });
    try {
      const resultado = await apiClient.login(email, password);
      set({
        usuario: {
          id: resultado.usuario.id,
          email: resultado.usuario.email,
          nombre: resultado.usuario.nombre,
          rol: resultado.usuario.sedeRoles[0]?.rol.nombre,
        },
        cargando: false,
      });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : "Error de autenticación",
        cargando: false,
      });
      throw error;
    }
  },

  logout: async () => {
    await apiClient.logout();
    set({ usuario: null });
  },

  verificarAuth: async () => {
    if (apiClient.isAuthenticated()) {
      set({ usuario: { id: "", email: "", nombre: "", rol: "" } });
    }
  },
}));

// frontend/src/hooks/useWebSocket.ts
// Hook para conectar a WebSocket

import { useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";

export function useWebSocket(sedeId: string, usuarioRol?: string) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("accessToken");

    socketRef.current = io(
      process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001",
      {
        auth: { token },
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        reconnectionAttempts: 5,
      }
    );

    socketRef.current.on("connect", () => {
      console.log("✅ WebSocket conectado");

      // Registrarse en salas según rol
      if (usuarioRol === "ADMISIONES") {
        socketRef.current?.emit("admisiones:registrar-modulo", {
          modulo_id: localStorage.getItem("moduloId"),
        });
      } else if (usuarioRol === "CONSULTORIO") {
        socketRef.current?.emit("consultorio:registrar", {
          consultorio_id: localStorage.getItem("consultorioId"),
        });
      } else if (usuarioRol === "PACIENTE") {
        socketRef.current?.emit("paciente:conectar", { sedeId });
      }
    });

    socketRef.current.on("disconnect", () => {
      console.log("🔌 WebSocket desconectado");
    });

    return () => {
      socketRef.current?.disconnect();
    };
  }, [sedeId, usuarioRol]);

  return socketRef.current;
}

// frontend/src/hooks/useCola.ts
// Hook para actualizar cola en tiempo real

import { useEffect, useState } from "react";
import { useWebSocket } from "./useWebSocket";
import { apiClient } from "@/lib/api";

export function useCola(sedeId: string) {
  const [cola, setCola] = useState<any>(null);
  const [cargando, setCargando] = useState(true);
  const socket = useWebSocket(sedeId, "ADMISIONES");

  useEffect(() => {
    // Cargar cola inicial
    cargarCola();

    // Escuchar actualizaciones
    socket?.on("cola:actualizada", () => {
      cargarCola();
    });

    socket?.on("turno:nuevo", () => {
      cargarCola();
    });

    socket?.on("turno:estado_cambio", () => {
      cargarCola();
    });

    return () => {
      socket?.off("cola:actualizada");
      socket?.off("turno:nuevo");
      socket?.off("turno:estado_cambio");
    };
  }, [sedeId, socket]);

  async function cargarCola() {
    try {
      const response = await apiClient.obtenerColaAdmisiones(sedeId);
      setCola(response.data.data);
    } finally {
      setCargando(false);
    }
  }

  return { cola, cargando, refrescar: cargarCola };
}
