// frontend/src/lib/auth.ts — Store de autenticación con Zustand

import { create } from "zustand";
import { apiClient } from "@/lib/api";

interface SedeRol {
  sede: { id: string; nombre: string };
  rol: { nombre: string; permisos: Record<string, boolean> };
}

interface Usuario {
  id: string;
  email: string;
  nombre: string;
  apellido?: string;
  estado?: string;
  sedeRoles: SedeRol[];
}

interface AuthState {
  usuario: Usuario | null;
  accessToken: string | null;
  login: (email: string, password: string) => Promise<{ accessToken: string; refreshToken: string; usuario: Usuario }>;
  logout: () => void;
  setUsuario: (usuario: Usuario | null) => void;
}

function cargarUsuarioDesdeStorage(): Usuario | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("usuario");
    if (raw) return JSON.parse(raw) as Usuario;
  } catch { /* ignore */ }
  return null;
}

export const useAuthStore = create<AuthState>((set) => ({
  usuario: cargarUsuarioDesdeStorage(),
  accessToken: typeof window !== "undefined" ? localStorage.getItem("access_token") : null,

  login: async (email: string, password: string) => {
    const response = await apiClient.login(email, password);
    const result = response?.data || response;

    const usuario: Usuario = {
      id: result.usuario?.id || "",
      email: result.usuario?.email || email,
      nombre: result.usuario?.nombre || "",
      apellido: result.usuario?.apellido,
      estado: result.usuario?.estado,
      sedeRoles: result.usuario?.sedeRoles || [],
    };

    const accessToken = result.accessToken || result.access_token || "";
    const refreshToken = result.refreshToken || result.refresh_token || "";

    localStorage.setItem("usuario", JSON.stringify(usuario));
    set({ usuario, accessToken });

    return { accessToken, refreshToken, usuario };
  },

  logout: () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      localStorage.removeItem("sedeId");
      localStorage.removeItem("usuario");
    }
    set({ usuario: null, accessToken: null });
  },

  setUsuario: (usuario) => {
    if (usuario && typeof window !== "undefined") {
      localStorage.setItem("usuario", JSON.stringify(usuario));
    }
    set({ usuario });
  },
}));
