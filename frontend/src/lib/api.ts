const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("access_token");
}

async function request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string> || {}),
  };
  const res = await fetch(`${API_URL}${path}`, { ...options, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body?.error?.message || `Error ${res.status}`);
  }
  return body;
}

export const apiClient = {
  // ── Auth ──
  login: (email: string, password: string) =>
    request("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  logout: () => request("/api/auth/logout", { method: "POST" }),
  me: () => request("/api/auth/me"),
  sedeDefault: () => request("/api/sede-default"),

  // ── Turnos ──
  crearTurno: (sedeId: string, data: any) =>
    request(`/api/turnos?sede_id=${sedeId}`, { method: "POST", body: JSON.stringify(data) }),
  obtenerTurno: (id: string) => request(`/api/turnos/${id}`),
  cambiarEstadoTurno: (id: string, data: any) =>
    request(`/api/turnos/${id}/estado`, { method: "PATCH", body: JSON.stringify(data) }),
  derivarTurno: (id: string, data: any) =>
    request(`/api/turnos/${id}/derivar`, { method: "POST", body: JSON.stringify(data) }),
  devolverTurno: (id: string, data: any) =>
    request(`/api/turnos/${id}/devolver`, { method: "POST", body: JSON.stringify(data) }),
  cancelarTurno: (id: string) => request(`/api/turnos/${id}`, { method: "DELETE" }),

  // ── Admisiones ──
  getColaAdmisiones: (sedeId: string, moduloId?: string) =>
    request(`/api/admisiones/${sedeId}/cola${moduloId ? `?modulo_id=${moduloId}` : ""}`),
  getModulosAdmisiones: (sedeId: string) =>
    request(`/api/admisiones/${sedeId}/modulos`),
  getKpiAdmisiones: (sedeId: string) =>
    request(`/api/admisiones/${sedeId}/kpi`),
  historialReciente: (sedeId: string) =>
    request(`/api/admisiones/${sedeId}/historial-reciente`),
  pausarModulo: (sedeId: string, moduloId: string, nuevo_estado: string) =>
    request(`/api/admisiones/${sedeId}/modulos/${moduloId}/estado`, {
      method: "PATCH",
      body: JSON.stringify({ nuevo_estado }),
    }),

  // ── Consultorios ──
  getPendientesConsultorio: (sedeId: string) =>
    request(`/api/consultorios/${sedeId}/pendientes`),
  getConsultorios: (sedeId: string) =>
    request(`/api/consultorios/${sedeId}/todos`),
  llamarPacienteConsultorio: (consultorioId: string) =>
    request(`/api/consultorios/${consultorioId}/llamar`, { method: "POST" }),
  iniciarConsultorioTurno: (consultorioId: string, turnoId: string) =>
    request(`/api/consultorios/${consultorioId}/iniciar/${turnoId}`, { method: "POST" }),
  completarConsultorioTurno: (consultorioId: string, turnoId: string) =>
    request(`/api/consultorios/${consultorioId}/completar/${turnoId}`, { method: "POST" }),

  // ── TV ──
  listarSesionesTV: (sedeId: string) =>
    request(`/api/tv/sesiones/${sedeId}`),
  crearSesionTV: (sedeId: string) =>
    request("/api/tv/sesion", { method: "POST", body: JSON.stringify({ sede_id: sedeId }) }),
  tvInfo: (token: string) => request(`/api/tv/${token}`),
  tvEventos: (token: string) => request(`/api/tv/${token}/eventos`),

  // ── Admin — Usuarios ──
  listarUsuarios: (sedeId?: string) =>
    request(`/api/admin/usuarios${sedeId ? `?sede_id=${sedeId}` : ""}`),
  activarUsuario: (id: string) =>
    request(`/api/admin/usuarios/${id}/activar`, { method: "PATCH" }),
  desactivarUsuario: (id: string) =>
    request(`/api/admin/usuarios/${id}/desactivar`, { method: "PATCH" }),
  crearUsuario: (data: any) =>
    request("/api/admin/usuarios", { method: "POST", body: JSON.stringify(data) }),
  resetPassword: (id: string) =>
    request(`/api/admin/usuarios/${id}/reset-password`, { method: "POST" }),

  // ── Admin — Consultorios ──
  listarConsultorios: (sedeId?: string) =>
    request(`/api/admin/consultorios${sedeId ? `?sede_id=${sedeId}` : ""}`),
  asignarConsultorio: (consultorioId: string, usuarioId: string | null) =>
    request(`/api/admin/consultorios/${consultorioId}/asignar`, { method: "PATCH", body: JSON.stringify({ usuario_id: usuarioId }) }),
};
