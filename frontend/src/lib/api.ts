// frontend/src/lib/api.ts — Cliente HTTP con Axios para el backend

import axios, { AxiosInstance, AxiosRequestConfig } from "axios";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

// ============================================================================
// INSTANCIA DE AXIOS
// ============================================================================

const axiosInstance: AxiosInstance = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Interceptor: agregar token JWT a cada request
axiosInstance.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("access_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// Interceptor: manejar token expirado (401) y refrescar
axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        const refreshToken = localStorage.getItem("refresh_token");
        if (!refreshToken) throw new Error("No refresh token");

        const { data } = await axios.post(`${API_URL}/api/auth/refresh`, {
          refresh_token: refreshToken,
        });

        localStorage.setItem("access_token", data.access_token);
        if (data.refresh_token) {
          localStorage.setItem("refresh_token", data.refresh_token);
        }

        originalRequest.headers.Authorization = `Bearer ${data.access_token}`;
        return axiosInstance(originalRequest);
      } catch {
        // No se pudo refrescar — limpiar sesión y redirigir
        localStorage.removeItem("access_token");
        localStorage.removeItem("refresh_token");
        if (typeof window !== "undefined") {
          window.location.href = "/login";
        }
      }
    }

    return Promise.reject(error);
  }
);

// ============================================================================
// API CLIENT TIPADO
// ============================================================================

export const apiClient = {
  // --- Turnos ---
  async crearTurno(sedeId: string, datos: Record<string, unknown>) {
    const { data } = await axiosInstance.post(`/turnos`, { sede_id: sedeId, ...datos });
    return data;
  },

  async obtenerTurno(turnoId: string) {
    const { data } = await axiosInstance.get(`/turnos/${turnoId}`);
    return data;
  },

  async obtenerTurnoPorCodigo(codigo: string, sedeId: string) {
    const { data } = await axiosInstance.get(`/turnos/codigo/${codigo}`, {
      params: { sede_id: sedeId },
    });
    return data;
  },

  async cambiarEstadoTurno(turnoId: string, payload: Record<string, unknown>) {
    const { data } = await axiosInstance.patch(`/turnos/${turnoId}/estado`, payload);
    return data;
  },

  async derivarTurno(turnoId: string, payload: Record<string, unknown>) {
    const { data } = await axiosInstance.post(`/turnos/${turnoId}/derivar`, payload);
    return data;
  },

  async reasignarTurno(turnoId: string, payload: Record<string, unknown>) {
    const { data } = await axiosInstance.post(`/turnos/${turnoId}/reasignar`, payload);
    return data;
  },

  async devolverTurno(turnoId: string, payload: Record<string, unknown>) {
    const { data } = await axiosInstance.post(`/turnos/${turnoId}/devolver`, payload);
    return data;
  },

  // --- Admisiones ---
  async getColaAdmisiones(sedeId: string) {
    const { data } = await axiosInstance.get(`/admisiones/${sedeId}/cola`);
    return data;
  },

  async getModulosAdmisiones(sedeId: string) {
    const { data } = await axiosInstance.get(`/admisiones/${sedeId}/modulos`);
    return data;
  },

  async getKpiAdmisiones(sedeId: string) {
    const { data } = await axiosInstance.get(`/admisiones/${sedeId}/kpi`);
    return data;
  },

  // --- Consultorios ---
  async getPendientesConsultorio(sedeId: string) {
    const { data } = await axiosInstance.get(`/consultorios/${sedeId}/pendientes`);
    return data;
  },

  async llamarPacienteConsultorio(consultorioId: string) {
    const { data } = await axiosInstance.post(`/consultorios/${consultorioId}/llamar`);
    return data;
  },

  async completarConsultorio(consultorioId: string) {
    const { data } = await axiosInstance.post(`/consultorios/${consultorioId}/completar`);
    return data;
  },

  // --- TV ---
  async getTVEventos(token: string) {
    const { data } = await axiosInstance.get(`/tv/${token}/eventos`);
    return data;
  },

  // --- Auth ---
  async login(email: string, password: string) {
    const { data } = await axiosInstance.post(`/auth/login`, { email, password });
    return data;
  },

  async logout() {
    const { data } = await axiosInstance.post(`/auth/logout`);
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    return data;
  },

  async getMe() {
    const { data } = await axiosInstance.get(`/auth/me`);
    return data;
  },
};

export default axiosInstance;
