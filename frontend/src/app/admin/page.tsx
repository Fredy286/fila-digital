"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import { apiClient } from "@/lib/api";

type Tab = "dashboard" | "turnos" | "sede" | "tv" | "usuarios" | "consultorios";

const ESTADO_COLORES: Record<string, string> = {
  EN_ESPERA: "bg-yellow-100 text-yellow-700",
  LLAMADO: "bg-blue-100 text-blue-700",
  LLEGO_ADMISIONES: "bg-indigo-100 text-indigo-700",
  EN_ADMISIONES: "bg-purple-100 text-purple-700",
  REGISTRADO: "bg-cyan-100 text-cyan-700",
  DERIVADO_CONSULTORIO: "bg-teal-100 text-teal-700",
  EN_CONSULTA: "bg-green-100 text-green-700",
  COMPLETADO: "bg-gray-100 text-gray-500",
  ANULADO: "bg-red-100 text-red-700",
  NO_SHOW: "bg-orange-100 text-orange-700",
};

export default function AdminPage() {
  const router = useRouter();
  const { usuario, logout } = useAuthStore();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [sedeId, setSedeId] = useState("");
  const [stats, setStats] = useState<any>(null);
  const [turnos, setTurnos] = useState<any[]>([]);
  const [sesionesTv, setSesionesTv] = useState<any[]>([]);
  const [cargando, setCargando] = useState(true);
  const [cargandoTv, setCargandoTv] = useState(false);
  const [error, setError] = useState("");
  const [tvCreada, setTvCreada] = useState<any>(null);
  const [urlCopiadaId, setUrlCopiadaId] = useState<string | null>(null);

  // Consultorios
  const [consultorios, setConsultorios] = useState<any[]>([]);
  const [cargandoConsultorios, setCargandoConsultorios] = useState(false);
  const [asignandoConsultorio, setAsignandoConsultorio] = useState<string | null>(null);
  const [errorConsultorios, setErrorConsultorios] = useState("");
  const [medicosDisponibles, setMedicosDisponibles] = useState<any[]>([]);

  // Usuarios
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [cargandoUsuarios, setCargandoUsuarios] = useState(false);
  const [accionandoUsuario, setAccionandoUsuario] = useState<string | null>(null);
  const [passwordTemporal, setPasswordTemporal] = useState<{ id: string; pass: string } | null>(null);
  const [mostrarCrear, setMostrarCrear] = useState(false);
  const [nuevoUsuario, setNuevoUsuario] = useState({ nombre: "", email: "", password: "", rol_nombre: "ADMISIONES" });
  const [errorUsuarios, setErrorUsuarios] = useState("");

  useEffect(() => {
    const sid = localStorage.getItem("sedeId") || "";
    if (!sid && !usuario) { router.push("/login"); return; }
    setSedeId(sid);
  }, [usuario, router]);

  const cargarDashboard = useCallback(async () => {
    if (!sedeId) return;
    setCargando(true);
    setError("");
    try {
      const [kpiRes, turnosRes] = await Promise.all([
        apiClient.getKpiAdmisiones(sedeId),
        apiClient.getColaAdmisiones(sedeId),
      ]);
      setStats(kpiRes?.data || kpiRes);
      const cola = turnosRes?.data || turnosRes;
      setTurnos(cola?.turnos || []);
    } catch {
      setError("Error cargando datos. Verifique la conexión con el servidor.");
    } finally {
      setCargando(false);
    }
  }, [sedeId]);

  const cargarSesionesTv = useCallback(async () => {
    if (!sedeId) return;
    setCargandoTv(true);
    try {
      const res = await apiClient.listarSesionesTV(sedeId);
      setSesionesTv(res?.data || []);
    } catch {
      setSesionesTv([]);
    } finally {
      setCargandoTv(false);
    }
  }, [sedeId]);

  useEffect(() => {
    if (sedeId) cargarDashboard();
  }, [sedeId, cargarDashboard]);

  useEffect(() => {
    if (tab === "tv" && sedeId) cargarSesionesTv();
  }, [tab, sedeId, cargarSesionesTv]);

  const cargarUsuarios = useCallback(async () => {
    setCargandoUsuarios(true);
    setErrorUsuarios("");
    try {
      const res = await apiClient.listarUsuarios(sedeId);
      setUsuarios(res?.data || []);
    } catch {
      setErrorUsuarios("Error cargando usuarios.");
    } finally {
      setCargandoUsuarios(false);
    }
  }, [sedeId]);

  useEffect(() => {
    if (tab === "usuarios" && sedeId) cargarUsuarios();
  }, [tab, sedeId, cargarUsuarios]);

  const cargarConsultorios = useCallback(async () => {
    setCargandoConsultorios(true);
    setErrorConsultorios("");
    try {
      const [cRes, uRes] = await Promise.all([
        apiClient.listarConsultorios(sedeId),
        apiClient.listarUsuarios(sedeId),
      ]);
      setConsultorios(cRes?.data || []);
      const medicos = (uRes?.data || []).filter((u: any) =>
        u.sedeRoles?.some((sr: any) => sr.rol === "CONSULTORIO" || sr.rol === "MEDICO")
      );
      setMedicosDisponibles(medicos);
    } catch {
      setErrorConsultorios("Error cargando consultorios.");
    } finally {
      setCargandoConsultorios(false);
    }
  }, [sedeId]);

  useEffect(() => {
    if (tab === "consultorios" && sedeId) cargarConsultorios();
  }, [tab, sedeId, cargarConsultorios]);

  async function asignarMedico(consultorioId: string, usuarioId: string | null) {
    setAsignandoConsultorio(consultorioId);
    setErrorConsultorios("");
    try {
      await apiClient.asignarConsultorio(consultorioId, usuarioId);
      await cargarConsultorios();
    } catch (e: any) {
      setErrorConsultorios(e.message || "Error al asignar médico");
    } finally {
      setAsignandoConsultorio(null);
    }
  }

  async function toggleEstadoUsuario(u: any) {
    setAccionandoUsuario(u.id);
    try {
      if (u.estado === "ACTIVO") {
        await apiClient.desactivarUsuario(u.id);
      } else {
        await apiClient.activarUsuario(u.id);
      }
      await cargarUsuarios();
    } catch (e: any) {
      setErrorUsuarios(e.message || "Error al cambiar estado");
    } finally {
      setAccionandoUsuario(null);
    }
  }

  async function resetarPassword(id: string) {
    if (!window.confirm("¿Resetear contraseña de este usuario?")) return;
    setAccionandoUsuario(id);
    try {
      const res = await apiClient.resetPassword(id);
      setPasswordTemporal({ id, pass: res?.data?.password_temporal || "" });
    } catch (e: any) {
      setErrorUsuarios(e.message || "Error al resetear contraseña");
    } finally {
      setAccionandoUsuario(null);
    }
  }

  async function crearUsuario(e: React.FormEvent) {
    e.preventDefault();
    setAccionandoUsuario("nuevo");
    setErrorUsuarios("");
    try {
      await apiClient.crearUsuario({ ...nuevoUsuario, sede_id: sedeId });
      setMostrarCrear(false);
      setNuevoUsuario({ nombre: "", email: "", password: "", rol_nombre: "ADMISIONES" });
      await cargarUsuarios();
    } catch (err: any) {
      setErrorUsuarios(err.message || "Error al crear usuario");
    } finally {
      setAccionandoUsuario(null);
    }
  }

  function handleLogout() {
    logout();
    localStorage.clear();
    router.push("/login");
  }

  async function crearSesionTV() {
    setCargandoTv(true);
    setTvCreada(null);
    try {
      const res = await apiClient.crearSesionTV(sedeId);
      setTvCreada(res?.data || res);
      await cargarSesionesTv();
    } catch (e: any) {
      alert(e?.response?.data?.error?.message || "Error al crear sesión TV");
    } finally {
      setCargandoTv(false);
    }
  }

  function copiarUrl(url: string, id: string) {
    navigator.clipboard.writeText(url).then(() => {
      setUrlCopiadaId(id);
      setTimeout(() => setUrlCopiadaId(null), 2000);
    });
  }

  const TABS: { id: Tab; label: string; icon: string }[] = [
    { id: "dashboard", label: "Dashboard", icon: "📊" },
    { id: "turnos", label: "Turnos de hoy", icon: "🎫" },
    { id: "tv", label: "Pantalla TV", icon: "📺" },
    { id: "sede", label: "Configuración", icon: "⚙️" },
    { id: "usuarios", label: "Usuarios", icon: "👥" },
    { id: "consultorios", label: "Consultorios", icon: "🩺" },
  ];

  const frontendUrl =
    process.env.NEXT_PUBLIC_API_URL?.replace(":3001", ":3000") ||
    "http://localhost:3000";

  return (
    <div className="min-h-screen bg-gray-100">
      {/* ── Header ── */}
      <div className="bg-white shadow-sm px-6 py-4">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-purple-600 rounded-lg flex items-center justify-center text-white font-bold text-lg">
              AD
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Panel de Administración</h1>
              <p className="text-xs text-gray-500">Fila Digital — Famisanar</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right hidden md:block">
              <p className="font-semibold text-gray-700 text-sm">
                {usuario?.nombre || "Admin"}
              </p>
              <p className="text-xs text-gray-400">
                {usuario?.sedeRoles?.[0]?.rol?.nombre}
              </p>
            </div>
            <button
              onClick={handleLogout}
              className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-semibold transition"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="bg-white border-b shadow-sm">
        <div className="max-w-7xl mx-auto flex overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-6 py-4 font-semibold text-sm whitespace-nowrap border-b-2 transition ${
                tab === t.id
                  ? "border-purple-600 text-purple-600"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-6">
        {error && (
          <div className="bg-red-50 border-l-4 border-red-500 p-4 mb-6 rounded-xl text-red-700 text-sm">
            ⚠️ {error}
          </div>
        )}

        {/* ── TAB: Dashboard ── */}
        {tab === "dashboard" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">
                Resumen del día
              </h2>
              <button
                onClick={cargarDashboard}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-semibold"
              >
                🔄 Actualizar
              </button>
            </div>

            {cargando ? (
              <div className="flex justify-center py-16">
                <div className="animate-spin rounded-full h-10 w-10 border-4 border-purple-600 border-t-transparent" />
              </div>
            ) : (
              <>
                {/* KPIs */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
                  {[
                    { label: "Total turnos", valor: stats?.totalTurnos ?? 0, color: "text-blue-600", bg: "bg-blue-50" },
                    { label: "Completados", valor: stats?.completados ?? 0, color: "text-green-600", bg: "bg-green-50" },
                    { label: "En espera", valor: stats?.enEspera ?? 0, color: "text-yellow-600", bg: "bg-yellow-50" },
                    { label: "No shows", valor: stats?.noShows ?? 0, color: "text-red-600", bg: "bg-red-50" },
                    { label: "T. promedio", valor: `${stats?.tiempoPromedioMinutos ?? 0}m`, color: "text-purple-600", bg: "bg-purple-50" },
                  ].map((k) => (
                    <div key={k.label} className={`${k.bg} rounded-2xl p-5 text-center`}>
                      <p className="text-xs text-gray-500 font-medium mb-1">
                        {k.label}
                      </p>
                      <p className={`text-3xl font-bold ${k.color}`}>{k.valor}</p>
                    </div>
                  ))}
                </div>

                {/* Accesos rápidos */}
                <h3 className="text-base font-bold text-gray-700 mb-4">
                  Accesos rápidos
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  {[
                    { href: "/admisiones", icon: "🏪", title: "Panel Admisiones", desc: "Gestionar cola de espera" },
                    { href: "/consultorio", icon: "🩺", title: "Panel Consultorio", desc: "Atender pacientes" },
                    { href: "/paciente", icon: "🎫", title: "Formulario Paciente", desc: "Generar turno manualmente" },
                    { href: "#", icon: "📺", title: "Pantalla TV", desc: "Gestionar sesiones", onClick: () => setTab("tv") },
                  ].map((item) => (
                    <a
                      key={item.title}
                      href={item.href}
                      onClick={item.onClick ? (e) => { e.preventDefault(); item.onClick!(); } : undefined}
                      className="bg-white rounded-2xl shadow p-6 flex items-center gap-4 hover:shadow-md transition cursor-pointer"
                    >
                      <span className="text-4xl">{item.icon}</span>
                      <div>
                        <p className="font-bold text-gray-800">{item.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{item.desc}</p>
                      </div>
                    </a>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* ── TAB: Turnos del día ── */}
        {tab === "turnos" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">
                Turnos de hoy ({turnos.length})
              </h2>
              <button
                onClick={cargarDashboard}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-semibold"
              >
                🔄 Actualizar
              </button>
            </div>

            {cargando ? (
              <div className="flex justify-center py-16">
                <div className="animate-spin rounded-full h-10 w-10 border-4 border-purple-600 border-t-transparent" />
              </div>
            ) : turnos.length === 0 ? (
              <div className="bg-white rounded-2xl shadow p-16 text-center text-gray-400">
                <p className="text-5xl mb-4">📭</p>
                <p className="text-lg">No hay turnos registrados hoy</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl shadow overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      {["Turno", "Paciente", "Servicio", "Cola", "Estado", "Prioridad"].map(
                        (h) => (
                          <th
                            key={h}
                            className="px-4 py-3 text-left font-semibold text-gray-600 text-xs uppercase tracking-wide"
                          >
                            {h}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {turnos.map((t: any) => (
                      <tr key={t.id} className="hover:bg-gray-50 transition">
                        <td className="px-4 py-3 font-mono font-bold text-blue-700">
                          {t.codigo_turno}
                        </td>
                        <td className="px-4 py-3 text-gray-800">
                          {t.paciente?.nombre_completo || t.paciente_nombre || "—"}
                        </td>
                        <td className="px-4 py-3 text-gray-500 max-w-[160px] truncate">
                          {t.tipo_servicio || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                              t.tipo_cola === "ADMISIONES"
                                ? "bg-blue-100 text-blue-700"
                                : "bg-green-100 text-green-700"
                            }`}
                          >
                            {t.tipo_cola === "ADMISIONES" ? "Admisiones" : "Consultorio"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                              ESTADO_COLORES[t.estado] || "bg-gray-100 text-gray-500"
                            }`}
                          >
                            {t.estado?.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {t.es_prioritario ? (
                            <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full font-semibold">
                              ⭐ {t.tipo_prioridad?.replace(/_/g, " ") || "Prioritario"}
                            </span>
                          ) : (
                            <span className="text-gray-400 text-xs">Normal</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Pantalla TV ── */}
        {tab === "tv" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">
                Gestión de pantalla TV
              </h2>
              <button
                onClick={crearSesionTV}
                disabled={cargandoTv}
                className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-semibold disabled:opacity-50 transition"
              >
                {cargandoTv ? "Creando..." : "➕ Nueva sesión TV"}
              </button>
            </div>

            {/* URL recién creada */}
            {tvCreada && (
              <div className="bg-green-50 border-2 border-green-400 rounded-2xl p-6 mb-6">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-2xl">✅</span>
                  <h3 className="font-bold text-green-800 text-lg">
                    Sesión TV creada exitosamente
                  </h3>
                </div>
                <p className="text-sm text-gray-600 mb-3">
                  Abra esta URL en el televisor o Smart TV de la sala de espera:
                </p>
                <div className="bg-white rounded-xl p-4 border border-green-200 flex items-center gap-3 mb-4">
                  <p className="font-mono text-sm text-gray-800 flex-1 break-all">
                    {tvCreada.url}
                  </p>
                  <button
                    onClick={() => copiarUrl(tvCreada.url, "nueva")}
                    className="shrink-0 bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-green-700 transition"
                  >
                    {urlCopiadaId === "nueva" ? "✓ Copiado" : "📋 Copiar"}
                  </button>
                </div>
                <a
                  href={tvCreada.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block text-blue-600 text-sm font-semibold hover:underline"
                >
                  Abrir pantalla TV →
                </a>
              </div>
            )}

            {/* Sesiones existentes */}
            <div className="bg-white rounded-2xl shadow overflow-hidden">
              <div className="px-6 py-4 bg-gray-50 border-b flex justify-between items-center">
                <h3 className="font-bold text-gray-800">Sesiones activas e historial</h3>
                <button
                  onClick={cargarSesionesTv}
                  className="text-blue-600 text-sm font-semibold hover:text-blue-700"
                >
                  🔄 Actualizar
                </button>
              </div>

              {cargandoTv ? (
                <div className="flex justify-center py-10">
                  <div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-600 border-t-transparent" />
                </div>
              ) : sesionesTv.length === 0 ? (
                <div className="p-12 text-center text-gray-400">
                  <p className="text-3xl mb-2">📺</p>
                  <p>No hay sesiones TV configuradas</p>
                  <p className="text-sm mt-1">
                    Cree una sesión para activar la pantalla
                  </p>
                </div>
              ) : (
                <div className="divide-y">
                  {sesionesTv.map((s: any) => {
                    const tvUrl = `${frontendUrl}/tv/${s.token?.replace("...", "")}`;
                    return (
                      <div
                        key={s.id}
                        className="px-6 py-4 flex items-center gap-4"
                      >
                        <div
                          className={`w-3 h-3 rounded-full shrink-0 ${
                            s.activo ? "bg-green-500" : "bg-gray-300"
                          }`}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className="font-mono text-sm text-gray-700">
                              Token: {s.token}
                            </span>
                            <span
                              className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                                s.activo
                                  ? "bg-green-100 text-green-700"
                                  : "bg-gray-100 text-gray-500"
                              }`}
                            >
                              {s.activo ? "Activa" : "Inactiva"}
                            </span>
                          </div>
                          <p className="text-xs text-gray-400">
                            Creada:{" "}
                            {new Date(s.creado_en).toLocaleString("es-CO")} · Estado: {s.estado}
                          </p>
                        </div>
                        {s.activo && (
                          <div className="flex gap-2 shrink-0">
                            <button
                              onClick={() => copiarUrl(`${frontendUrl}/tv/${s.token?.split("...")?.[0]}`, s.id)}
                              className="text-xs bg-blue-100 text-blue-700 px-3 py-1.5 rounded-lg font-semibold hover:bg-blue-200 transition"
                            >
                              {urlCopiadaId === s.id ? "✓ Copiado" : "📋 URL"}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-6 bg-blue-50 rounded-2xl p-5 border border-blue-200">
              <h3 className="font-bold text-blue-800 mb-2">
                💡 Cómo configurar la pantalla TV
              </h3>
              <ol className="text-sm text-blue-700 space-y-1 list-decimal list-inside">
                <li>Cree una nueva sesión TV con el botón de arriba</li>
                <li>Copie la URL generada</li>
                <li>En el televisor, abra el navegador y pegue la URL</li>
                <li>Active el modo pantalla completa (F11 o botón del TV)</li>
                <li>La pantalla se actualiza automáticamente en tiempo real</li>
              </ol>
            </div>
          </div>
        )}

        {/* ── TAB: Configuración ── */}
        {tab === "sede" && (
          <div>
            <h2 className="text-xl font-bold text-gray-800 mb-6">
              Configuración de sede
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl shadow p-6">
                <h3 className="font-bold text-gray-800 mb-4">
                  🕐 Horario de atención
                </h3>
                <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                  <p className="text-sm text-blue-700 font-semibold">
                    Horario activo
                  </p>
                  <p className="text-gray-700 mt-1 font-mono">00:00 — 23:59</p>
                  <p className="text-xs text-gray-400 mt-1">Todos los días</p>
                </div>
                <p className="text-xs text-gray-400 mt-3">
                  Para cambiar el horario, edite la tabla{" "}
                  <code className="bg-gray-100 px-1 rounded">ConfiguracionSede</code>{" "}
                  en Prisma Studio.
                </p>
              </div>

              <div className="bg-white rounded-2xl shadow p-6">
                <h3 className="font-bold text-gray-800 mb-4">
                  🔗 Enlace QR para pacientes
                </h3>
                <p className="text-sm text-gray-500 mb-3">
                  Comparte este enlace o imprímelo como QR para colocarlo en la
                  recepción:
                </p>
                <div className="bg-gray-100 p-3 rounded-xl font-mono text-sm break-all text-gray-700">
                  {frontendUrl}/paciente
                </div>
                <button
                  onClick={() =>
                    copiarUrl(`${frontendUrl}/paciente`, "paciente")
                  }
                  className="mt-3 w-full py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 text-sm font-semibold transition"
                >
                  {urlCopiadaId === "paciente" ? "✓ ¡Copiado!" : "📋 Copiar enlace"}
                </button>
              </div>

              <div className="bg-white rounded-2xl shadow p-6">
                <h3 className="font-bold text-gray-800 mb-4">
                  📊 Estado del sistema
                </h3>
                <div className="space-y-3">
                  {[
                    { label: "Versión", valor: "Fila Digital v1.0" },
                    { label: "Backend", valor: "● Activo", clase: "text-green-600 font-semibold" },
                    { label: "Base de datos", valor: "● Conectada", clase: "text-green-600 font-semibold" },
                    { label: "WebSocket", valor: "● Activo", clase: "text-green-600 font-semibold" },
                  ].map((item) => (
                    <div key={item.label} className="flex justify-between text-sm">
                      <span className="text-gray-500">{item.label}</span>
                      <span className={item.clase || "text-gray-800 font-semibold"}>
                        {item.valor}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl shadow p-6">
                <h3 className="font-bold text-gray-800 mb-4">
                  🛠️ Herramientas de desarrollo
                </h3>
                <div className="space-y-2 text-sm text-gray-600">
                  <p>
                    <code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs">npx prisma studio</code>{" "}
                    — Explorar la base de datos
                  </p>
                  <p>
                    <code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs">npx prisma migrate dev</code>{" "}
                    — Aplicar migraciones
                  </p>
                  <p>
                    <code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs">npx tsx prisma/seed.ts</code>{" "}
                    — Cargar datos de prueba
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB: Consultorios ── */}
        {tab === "consultorios" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">Gestión de consultorios</h2>
              <button
                onClick={cargarConsultorios}
                className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 text-sm font-semibold transition"
              >
                🔄 Actualizar
              </button>
            </div>

            {errorConsultorios && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm mb-4">
                ⚠️ {errorConsultorios}
              </div>
            )}

            {cargandoConsultorios ? (
              <div className="flex justify-center py-16">
                <div className="animate-spin rounded-full h-10 w-10 border-4 border-purple-600 border-t-transparent" />
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {consultorios.map((c: any) => (
                  <div key={c.id} className="bg-white rounded-2xl shadow p-5 border border-gray-100">
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <h3 className="font-bold text-gray-800">{c.nombre}</h3>
                        {c.especialidad && (
                          <p className="text-xs text-gray-500 mt-0.5">{c.especialidad}</p>
                        )}
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${c.activo ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                        {c.activo ? "Activo" : "Inactivo"}
                      </span>
                    </div>

                    {c.usuario ? (
                      <div className="bg-green-50 rounded-xl p-3 mb-3 flex items-center gap-3">
                        <span className="text-2xl">👨‍⚕️</span>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-gray-800 text-sm">{c.usuario.nombre}</p>
                          <p className="text-xs text-gray-400 font-mono truncate">{c.usuario.email}</p>
                        </div>
                        <button
                          onClick={() => asignarMedico(c.id, null)}
                          disabled={asignandoConsultorio === c.id}
                          className="text-xs text-red-600 hover:text-red-800 font-semibold shrink-0 disabled:opacity-50"
                        >
                          {asignandoConsultorio === c.id ? "..." : "Quitar"}
                        </button>
                      </div>
                    ) : (
                      <div className="bg-gray-50 rounded-xl p-3 mb-3 text-center text-gray-400 text-sm">
                        Sin médico asignado
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Asignar médico:
                      </label>
                      <select
                        defaultValue=""
                        disabled={asignandoConsultorio === c.id}
                        onChange={(e) => {
                          if (e.target.value) asignarMedico(c.id, e.target.value);
                          e.target.value = "";
                        }}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:opacity-50"
                      >
                        <option value="">— Seleccionar médico —</option>
                        {medicosDisponibles.map((m: any) => (
                          <option key={m.id} value={m.id}>
                            {m.nombre}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Usuarios ── */}
        {tab === "usuarios" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">Usuarios del sistema</h2>
              <div className="flex gap-3">
                <button
                  onClick={cargarUsuarios}
                  className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 text-sm font-semibold transition"
                >
                  🔄 Actualizar
                </button>
                <button
                  onClick={() => setMostrarCrear((v) => !v)}
                  className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-semibold transition"
                >
                  ➕ Nuevo usuario
                </button>
              </div>
            </div>

            {errorUsuarios && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm mb-4">
                ⚠️ {errorUsuarios}
              </div>
            )}

            {passwordTemporal && (
              <div className="bg-green-50 border-2 border-green-400 rounded-2xl p-5 mb-5">
                <p className="font-bold text-green-800 mb-2">✅ Contraseña reseteada</p>
                <p className="text-sm text-gray-700 mb-2">Comparta esta contraseña temporal con el usuario:</p>
                <div className="flex items-center gap-3">
                  <code className="bg-white border border-green-300 rounded-lg px-4 py-2 text-lg font-mono font-bold text-gray-900">
                    {passwordTemporal.pass}
                  </code>
                  <button
                    onClick={() => navigator.clipboard.writeText(passwordTemporal.pass)}
                    className="text-xs bg-green-600 text-white px-3 py-2 rounded-lg font-semibold hover:bg-green-700"
                  >
                    📋 Copiar
                  </button>
                  <button
                    onClick={() => setPasswordTemporal(null)}
                    className="text-xs text-gray-400 hover:text-gray-600 ml-auto"
                  >
                    ✕ Cerrar
                  </button>
                </div>
              </div>
            )}

            {/* Formulario crear usuario */}
            {mostrarCrear && (
              <form onSubmit={crearUsuario} className="bg-white rounded-2xl shadow p-6 mb-6 border-2 border-purple-200">
                <h3 className="font-bold text-gray-800 mb-4">Crear nuevo usuario</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">Nombre completo *</label>
                    <input
                      type="text"
                      required
                      value={nuevoUsuario.nombre}
                      onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, nombre: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                      placeholder="Ej: Dr. Juan Pérez"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">Correo *</label>
                    <input
                      type="email"
                      required
                      value={nuevoUsuario.email}
                      onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, email: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                      placeholder="usuario@famisanar.com.co"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">Contraseña inicial *</label>
                    <input
                      type="text"
                      required
                      value={nuevoUsuario.password}
                      onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, password: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                      placeholder="Mínimo 8 caracteres"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1">Rol *</label>
                    <select
                      value={nuevoUsuario.rol_nombre}
                      onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, rol_nombre: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                    >
                      <option value="ADMISIONES">Admisiones</option>
                      <option value="CONSULTORIO">Consultorio / Médico</option>
                      <option value="COORDINADOR_SEDE">Coordinador de sede</option>
                    </select>
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    type="submit"
                    disabled={accionandoUsuario === "nuevo"}
                    className="px-5 py-2 bg-purple-600 text-white rounded-lg font-semibold text-sm hover:bg-purple-700 disabled:opacity-50 transition"
                  >
                    {accionandoUsuario === "nuevo" ? "Creando..." : "Crear usuario"}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMostrarCrear(false); setErrorUsuarios(""); }}
                    className="px-5 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}

            {/* Lista de usuarios */}
            <div className="bg-white rounded-2xl shadow overflow-hidden">
              {cargandoUsuarios ? (
                <div className="flex justify-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-4 border-purple-600 border-t-transparent" />
                </div>
              ) : usuarios.length === 0 ? (
                <div className="p-12 text-center text-gray-400">
                  <p className="text-3xl mb-2">👥</p>
                  <p>No hay usuarios registrados</p>
                </div>
              ) : (
                <div className="divide-y">
                  {usuarios.map((u: any) => {
                    const rolInfo = u.sedeRoles?.[0];
                    const ROL_COLOR: Record<string, string> = {
                      SUPERADMIN: "bg-purple-100 text-purple-700",
                      COORDINADOR_SEDE: "bg-orange-100 text-orange-700",
                      ADMISIONES: "bg-blue-100 text-blue-700",
                      CONSULTORIO: "bg-green-100 text-green-700",
                      MEDICO: "bg-green-100 text-green-700",
                    };
                    return (
                      <div key={u.id} className="px-6 py-4 flex items-center gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <p className="font-semibold text-gray-900 text-sm">{u.nombre}</p>
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${
                                ROL_COLOR[rolInfo?.rol] || "bg-gray-100 text-gray-500"
                              }`}
                            >
                              {rolInfo?.rol || "Sin rol"}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                                u.estado === "ACTIVO"
                                  ? "bg-green-100 text-green-700"
                                  : "bg-red-100 text-red-700"
                              }`}
                            >
                              {u.estado}
                            </span>
                          </div>
                          <p className="text-xs text-gray-400 font-mono">{u.email}</p>
                        </div>
                        <div className="flex gap-2 shrink-0">
                          <button
                            onClick={() => toggleEstadoUsuario(u)}
                            disabled={accionandoUsuario === u.id}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition disabled:opacity-50 ${
                              u.estado === "ACTIVO"
                                ? "bg-red-100 text-red-700 hover:bg-red-200"
                                : "bg-green-100 text-green-700 hover:bg-green-200"
                            }`}
                          >
                            {accionandoUsuario === u.id
                              ? "..."
                              : u.estado === "ACTIVO"
                              ? "Desactivar"
                              : "Activar"}
                          </button>
                          <button
                            onClick={() => resetarPassword(u.id)}
                            disabled={accionandoUsuario === u.id}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-600 hover:bg-gray-200 transition disabled:opacity-50"
                          >
                            🔑 Reset
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
