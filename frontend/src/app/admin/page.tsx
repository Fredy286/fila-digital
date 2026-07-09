"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import { apiClient } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { QRCodeCanvas } from "qrcode.react";

const DIAS_SEMANA = [
  { key: "lunes", label: "Lun" },
  { key: "martes", label: "Mar" },
  { key: "miercoles", label: "Mié" },
  { key: "jueves", label: "Jue" },
  { key: "viernes", label: "Vie" },
  { key: "sabado", label: "Sáb" },
  { key: "domingo", label: "Dom" },
];
const DIAS_DEFAULT = ["lunes", "martes", "miercoles", "jueves", "viernes"];

type Tab =
  | "dashboard"
  | "turnos"
  | "tv"
  | "config"
  | "consultorios"
  | "modulos"
  | "usuarios"
  | "historial"
  | "analiticas"
  | "sedes";

const ESTADO_COLORES: Record<string, string> = {
  EN_ESPERA: "bg-yellow-100 text-yellow-700",
  LLAMADO: "bg-blue-100 text-blue-700",
  LLEGO_MODULO: "bg-indigo-100 text-indigo-700",
  EN_ADMISIONES: "bg-purple-100 text-purple-700",
  REGISTRADO: "bg-cyan-100 text-cyan-700",
  DERIVADO_CONSULTORIO: "bg-teal-100 text-teal-700",
  EN_CONSULTA: "bg-green-100 text-green-700",
  COMPLETADO: "bg-gray-100 text-gray-500",
  CANCELADO: "bg-red-100 text-red-700",
  NO_SHOW: "bg-orange-100 text-orange-700",
  AUSENTE: "bg-orange-100 text-orange-700",
};

const ESTADO_LABELS: Record<string, string> = {
  EN_ESPERA: "En espera",
  LLAMADO: "Llamado",
  LLEGO_MODULO: "Llegó al módulo",
  EN_ADMISIONES: "En admisiones",
  REGISTRADO: "Registrado",
  DERIVADO_CONSULTORIO: "Asignado consultorio",
  EN_CONSULTA: "En consulta",
  COMPLETADO: "Completado",
  CANCELADO: "Cancelado",
  NO_SHOW: "Ausente",
  AUSENTE: "Ausente",
};

function getRol(usuario: any): string {
  const sr = usuario?.sedeRoles?.[0];
  if (!sr) return "";
  return sr.rol?.nombre || sr.rol || "";
}

export default function AdminPage() {
  const router = useRouter();
  const { usuario, logout } = useAuthStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [sedeId, setSedeId] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  const miRol = mounted ? getRol(usuario) : "";
  const esSuperAdmin = miRol === "SUPERADMIN";
  const esCoordinador = miRol === "COORDINADOR_SEDE" || esSuperAdmin;

  // Dashboard
  const [stats, setStats] = useState<any>(null);
  const [turnos, setTurnos] = useState<any[]>([]);
  const [cargandoDash, setCargandoDash] = useState(true);

  // TV
  const [sesionesTv, setSesionesTv] = useState<any[]>([]);
  const [cargandoTv, setCargandoTv] = useState(false);
  const [tvCreada, setTvCreada] = useState<any>(null);
  const [urlCopiada, setUrlCopiada] = useState<string | null>(null);
  const [mostrarQR, setMostrarQR] = useState(false);

  // Videos de anuncios para la TV
  const [videos, setVideos] = useState<any[]>([]);
  const [cargandoVideos, setCargandoVideos] = useState(false);
  const [subiendoVideo, setSubiendoVideo] = useState(false);
  const [tituloVideo, setTituloVideo] = useState("");
  const [archivoVideo, setArchivoVideo] = useState<File | null>(null);

  // Sedes (solo SUPERADMIN)
  const [sedes, setSedes] = useState<any[]>([]);
  const [cargandoSedes, setCargandoSedes] = useState(false);
  const [creandoSede, setCreandoSede] = useState(false);
  const [mostrarCrearSede, setMostrarCrearSede] = useState(false);
  const [nuevaSede, setNuevaSede] = useState({ nombre: "", direccion: "", ciudad: "" });

  // Consultorios
  const [consultorios, setConsultorios] = useState<any[]>([]);
  const [cargandoConsultorios, setCargandoConsultorios] = useState(false);
  const [medicosDisponibles, setMedicosDisponibles] = useState<any[]>([]);
  const [mostrarCrearConsultorio, setMostrarCrearConsultorio] = useState(false);
  const [nuevoConsultorio, setNuevoConsultorio] = useState({ nombre: "", especialidad: "", profesional: "" });
  const [asignandoConsultorio, setAsignandoConsultorio] = useState<string | null>(null);

  // Módulos
  const [modulos, setModulos] = useState<any[]>([]);
  const [cargandoModulos, setCargandoModulos] = useState(false);
  const [creandoModulo, setCreandoModulo] = useState(false);

  // Usuarios
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [cargandoUsuarios, setCargandoUsuarios] = useState(false);
  const [accionandoUsuario, setAccionandoUsuario] = useState<string | null>(null);
  const [passwordTemporal, setPasswordTemporal] = useState<{ id: string; pass: string } | null>(null);
  const [mostrarCrearUsuario, setMostrarCrearUsuario] = useState(false);
  const [nuevoUsuario, setNuevoUsuario] = useState({ nombre: "", email: "", password: "", rol_nombre: "ADMISIONES", sede_id: "" });

  // Config
  const [config, setConfig] = useState<any>(null);
  const [cargandoConfig, setCargandoConfig] = useState(false);
  const [editandoConfig, setEditandoConfig] = useState(false);
  const [configEdit, setConfigEdit] = useState<{ horario_inicio: string; horario_fin: string; dias_atencion: string[] }>({ horario_inicio: "", horario_fin: "", dias_atencion: DIAS_DEFAULT });

  // Historial (31 días) y Turnos del día (hoy solamente)
  const [historial, setHistorial] = useState<any[]>([]);
  const [cargandoHistorial, setCargandoHistorial] = useState(false);
  const [turnosHoy, setTurnosHoy] = useState<any[]>([]);
  const [cargandoTurnosHoy, setCargandoTurnosHoy] = useState(false);

  // Analíticas (SUPERADMIN)
  const [analiticas, setAnaliticas] = useState<any>(null);
  const [cargandoAnaliticas, setCargandoAnaliticas] = useState(false);

  const [error, setError] = useState("");

  useEffect(() => {
    const sid = localStorage.getItem("sedeId") || "";
    if (!sid && !usuario) { router.push("/login"); return; }
    setSedeId(sid);
  }, [usuario, router]);

  const cargarDashboard = useCallback(async () => {
    if (!sedeId) return;
    setCargandoDash(true);
    setError("");
    try {
      const [kpiRes, colaRes] = await Promise.all([
        apiClient.getKpiAdmisiones(sedeId),
        apiClient.getColaAdmisiones(sedeId),
      ]);
      setStats(kpiRes?.data || null);
      const cola = colaRes?.data || colaRes;
      setTurnos(cola?.turnos || []);
    } catch {
      setError("Error cargando datos. Verifique la conexión con el servidor.");
    } finally {
      setCargandoDash(false);
    }
  }, [sedeId]);

  useEffect(() => {
    if (sedeId) cargarDashboard();
  }, [sedeId, cargarDashboard]);

  // ── TV ──
  const cargarSesionesTv = useCallback(async () => {
    if (!sedeId) return;
    setCargandoTv(true);
    try {
      const res = await apiClient.listarSesionesTV(sedeId);
      setSesionesTv(res?.data || []);
    } catch { setSesionesTv([]); }
    finally { setCargandoTv(false); }
  }, [sedeId]);

  const cargarVideos = useCallback(async () => {
    if (!sedeId) return;
    setCargandoVideos(true);
    try {
      const res = await apiClient.listarVideos(sedeId);
      setVideos(res?.data || []);
    } catch { setVideos([]); }
    finally { setCargandoVideos(false); }
  }, [sedeId]);

  useEffect(() => {
    if (tab === "tv" && sedeId) {
      cargarSesionesTv();
      cargarVideos();
    }
  }, [tab, sedeId, cargarSesionesTv, cargarVideos]);

  // ── Sedes (SUPERADMIN) ──
  const cargarSedes = useCallback(async () => {
    setCargandoSedes(true);
    try {
      const res = await apiClient.listarSedes();
      setSedes(res?.data || []);
    } catch { setSedes([]); }
    finally { setCargandoSedes(false); }
  }, []);

  useEffect(() => {
    if (esSuperAdmin && (tab === "sedes" || tab === "usuarios")) cargarSedes();
  }, [tab, esSuperAdmin, cargarSedes]);

  async function crearSedeNueva(e: React.FormEvent) {
    e.preventDefault();
    setCreandoSede(true);
    try {
      await apiClient.crearSede({
        nombre: nuevaSede.nombre.trim(),
        direccion: nuevaSede.direccion.trim() || undefined,
        ciudad: nuevaSede.ciudad.trim() || undefined,
      });
      setMostrarCrearSede(false);
      setNuevaSede({ nombre: "", direccion: "", ciudad: "" });
      await cargarSedes();
      toast.success("Sede creada. Ahora cree sus usuarios, módulos y consultorios.");
    } catch (e: any) {
      toast.error(e?.message || "Error al crear la sede");
    } finally {
      setCreandoSede(false);
    }
  }

  async function subirVideoAnuncio(e: React.FormEvent) {
    e.preventDefault();
    if (!archivoVideo) { toast.error("Seleccione un archivo de video"); return; }
    setSubiendoVideo(true);
    try {
      await apiClient.subirVideo(sedeId, archivoVideo, tituloVideo.trim() || archivoVideo.name);
      setTituloVideo("");
      setArchivoVideo(null);
      const input = document.getElementById("input-video-anuncio") as HTMLInputElement | null;
      if (input) input.value = "";
      await cargarVideos();
      toast.success("Video subido — las pantallas TV lo mostrarán en unos segundos");
    } catch (e: any) {
      toast.error(e?.message || "Error al subir el video");
    } finally {
      setSubiendoVideo(false);
    }
  }

  async function eliminarVideoAnuncio(id: string, titulo: string) {
    const ok = await confirm({
      title: "Eliminar video",
      message: `¿Eliminar el video "${titulo}"? Dejará de mostrarse en las pantallas TV.`,
      confirmLabel: "Eliminar",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await apiClient.eliminarVideo(id);
      await cargarVideos();
      toast.success("Video eliminado");
    } catch (e: any) {
      toast.error(e?.message || "Error al eliminar el video");
    }
  }

  async function crearSesionTV() {
    setCargandoTv(true); setTvCreada(null);
    try {
      const res = await apiClient.crearSesionTV(sedeId);
      setTvCreada(res?.data || res);
      await cargarSesionesTv();
      toast.success("Sesión TV creada");
    } catch (e: any) { toast.error(e?.message || "Error al crear sesión TV"); }
    finally { setCargandoTv(false); }
  }

  async function eliminarSesionTV(token: string) {
    const ok = await confirm({ title: "Eliminar sesión TV", message: "¿Eliminar esta sesión? La pantalla quedará desconectada.", confirmLabel: "Eliminar", variant: "danger" });
    if (!ok) return;
    try {
      await apiClient.eliminarSesionTV(token);
      await cargarSesionesTv();
      toast.success("Sesión TV eliminada");
    } catch (e: any) { toast.error(e?.message || "Error al eliminar sesión"); }
  }

  function copiarUrl(url: string, id: string) {
    navigator.clipboard.writeText(url).then(() => {
      setUrlCopiada(id);
      setTimeout(() => setUrlCopiada(null), 2000);
      toast.success("URL copiada al portapapeles");
    });
  }

  function descargarQR() {
    const canvas = document.querySelector("#qr-paciente canvas") as HTMLCanvasElement | null;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "qr-pacientes-fila-digital.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success("Código QR descargado");
  }

  // ── Consultorios ──
  const cargarConsultorios = useCallback(async () => {
    if (!sedeId) return;
    setCargandoConsultorios(true);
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
    } catch { }
    finally { setCargandoConsultorios(false); }
  }, [sedeId]);

  useEffect(() => { if (tab === "consultorios" && sedeId) cargarConsultorios(); }, [tab, sedeId, cargarConsultorios]);

  async function crearConsultorio(e: React.FormEvent) {
    e.preventDefault();
    setAsignandoConsultorio("nuevo");
    try {
      await apiClient.crearConsultorio({ ...nuevoConsultorio, sede_id: sedeId });
      setMostrarCrearConsultorio(false);
      setNuevoConsultorio({ nombre: "", especialidad: "", profesional: "" });
      await cargarConsultorios();
      toast.success("Consultorio creado");
    } catch (e: any) { toast.error(e?.message || "Error al crear consultorio"); }
    finally { setAsignandoConsultorio(null); }
  }

  async function eliminarConsultorio(id: string, nombre: string) {
    const ok = await confirm({ title: "Eliminar consultorio", message: `¿Eliminar el consultorio "${nombre}"? Esta acción no se puede deshacer.`, confirmLabel: "Eliminar", variant: "danger" });
    if (!ok) return;
    try {
      await apiClient.eliminarConsultorio(id);
      await cargarConsultorios();
      toast.success("Consultorio eliminado");
    } catch (e: any) { toast.error(e?.message || "Error al eliminar"); }
  }

  async function asignarMedico(consultorioId: string, usuarioId: string | null) {
    setAsignandoConsultorio(consultorioId);
    try {
      await apiClient.asignarConsultorio(consultorioId, usuarioId);
      await cargarConsultorios();
      toast.success(usuarioId ? "Médico asignado" : "Médico removido");
    } catch (e: any) { toast.error(e?.message || "Error al asignar médico"); }
    finally { setAsignandoConsultorio(null); }
  }

  async function toggleEstadoConsultorio(id: string, estadoActual: string) {
    const nuevoEstado = estadoActual === "ACTIVO" ? "PAUSADO" : "ACTIVO";
    try {
      await apiClient.actualizarEstadoConsultorio(id, nuevoEstado);
      await cargarConsultorios();
    } catch (e: any) { toast.error(e?.message || "Error al cambiar estado"); }
  }

  // ── Módulos ──
  const cargarModulos = useCallback(async () => {
    if (!sedeId) return;
    setCargandoModulos(true);
    try {
      const res = await apiClient.listarModulos(sedeId);
      setModulos(res?.data || []);
    } catch { }
    finally { setCargandoModulos(false); }
  }, [sedeId]);

  useEffect(() => { if (tab === "modulos" && sedeId) cargarModulos(); }, [tab, sedeId, cargarModulos]);

  async function crearModulo() {
    setCreandoModulo(true);
    try {
      await apiClient.crearModulo({ sede_id: sedeId });
      await cargarModulos();
      toast.success("Módulo creado");
    } catch (e: any) { toast.error(e?.message || "Error al crear módulo"); }
    finally { setCreandoModulo(false); }
  }

  async function eliminarModulo(id: string, nombre: string) {
    const ok = await confirm({ title: "Eliminar módulo", message: `¿Eliminar "${nombre}"?`, confirmLabel: "Eliminar", variant: "danger" });
    if (!ok) return;
    try {
      await apiClient.eliminarModulo(id);
      await cargarModulos();
      toast.success("Módulo eliminado");
    } catch (e: any) { toast.error(e?.message || "Error al eliminar módulo"); }
  }

  async function toggleEstadoModulo(id: string, estadoActual: string) {
    const nuevoEstado = estadoActual === "ACTIVO" ? "CERRADO" : "ACTIVO";
    try {
      await apiClient.actualizarEstadoModulo(id, nuevoEstado);
      await cargarModulos();
    } catch (e: any) { toast.error(e?.message || "Error al cambiar estado"); }
  }

  // ── Usuarios ──
  const cargarUsuarios = useCallback(async () => {
    if (!sedeId) return;
    setCargandoUsuarios(true);
    try {
      const res = await apiClient.listarUsuarios(sedeId);
      setUsuarios(res?.data || []);
    } catch { }
    finally { setCargandoUsuarios(false); }
  }, [sedeId]);

  useEffect(() => { if (tab === "usuarios" && sedeId) cargarUsuarios(); }, [tab, sedeId, cargarUsuarios]);

  async function crearUsuario(e: React.FormEvent) {
    e.preventDefault();
    setAccionandoUsuario("nuevo");
    try {
      await apiClient.crearUsuario({ ...nuevoUsuario, sede_id: nuevoUsuario.sede_id || sedeId });
      setMostrarCrearUsuario(false);
      setNuevoUsuario({ nombre: "", email: "", password: "", rol_nombre: "ADMISIONES", sede_id: "" });
      await cargarUsuarios();
      toast.success("Usuario creado correctamente");
    } catch (e: any) { toast.error(e?.message || "Error al crear usuario"); }
    finally { setAccionandoUsuario(null); }
  }

  async function toggleEstadoUsuario(u: any) {
    const activar = u.estado !== "ACTIVO";
    const ok = await confirm({ title: activar ? "Activar usuario" : "Desactivar usuario", message: `¿Desea ${activar ? "activar" : "desactivar"} a ${u.nombre}?`, confirmLabel: activar ? "Activar" : "Desactivar", variant: activar ? "info" : "warning" });
    if (!ok) return;
    setAccionandoUsuario(u.id);
    try {
      if (u.estado === "ACTIVO") await apiClient.desactivarUsuario(u.id);
      else await apiClient.activarUsuario(u.id);
      await cargarUsuarios();
      toast.success(`Usuario ${activar ? "activado" : "desactivado"}`);
    } catch (e: any) { toast.error(e?.message || "Error al cambiar estado"); }
    finally { setAccionandoUsuario(null); }
  }

  async function eliminarUsuario(u: any) {
    const ok = await confirm({ title: "Eliminar usuario", message: `¿Eliminar permanentemente a "${u.nombre}"? Esta acción no se puede deshacer.`, confirmLabel: "Eliminar definitivamente", variant: "danger" });
    if (!ok) return;
    setAccionandoUsuario(u.id);
    try {
      await apiClient.eliminarUsuario(u.id);
      await cargarUsuarios();
      toast.success("Usuario eliminado");
    } catch (e: any) { toast.error(e?.message || "Error al eliminar usuario"); }
    finally { setAccionandoUsuario(null); }
  }

  async function resetarPassword(u: any) {
    const ok = await confirm({ title: "Resetear contraseña", message: `¿Resetear la contraseña de ${u.nombre}?`, confirmLabel: "Resetear", variant: "warning" });
    if (!ok) return;
    setAccionandoUsuario(u.id);
    try {
      const res = await apiClient.resetPassword(u.id);
      setPasswordTemporal({ id: u.id, pass: res?.data?.password_temporal || "" });
      toast.success("Contraseña reseteada");
    } catch (e: any) { toast.error(e?.message || "Error al resetear"); }
    finally { setAccionandoUsuario(null); }
  }

  // ── Configuración ──
  const cargarConfig = useCallback(async () => {
    if (!sedeId) return;
    setCargandoConfig(true);
    try {
      const res = await apiClient.getConfiguracion(sedeId);
      const raw = res?.data || {};
      // El backend devuelve cada clave como { valor, tipo }; aplanamos a su valor
      const data: Record<string, any> = {};
      for (const k in raw) {
        data[k] = raw[k] && typeof raw[k] === "object" && "valor" in raw[k] ? raw[k].valor : raw[k];
      }
      setConfig(data);
      setConfigEdit({
        horario_inicio: data.horario_inicio || "07:00",
        horario_fin: data.horario_fin || "18:00",
        dias_atencion: Array.isArray(data.dias_atencion) && data.dias_atencion.length ? data.dias_atencion : DIAS_DEFAULT,
      });
    } catch { }
    finally { setCargandoConfig(false); }
  }, [sedeId]);

  useEffect(() => { if (tab === "config" && sedeId) cargarConfig(); }, [tab, sedeId, cargarConfig]);

  async function guardarHorario() {
    if (!configEdit.horario_inicio || !configEdit.horario_fin) {
      toast.error("Defina la hora de inicio y de fin");
      return;
    }
    if (configEdit.horario_fin <= configEdit.horario_inicio) {
      toast.error("La hora de fin debe ser mayor que la de inicio");
      return;
    }
    if (!configEdit.dias_atencion.length) {
      toast.error("Seleccione al menos un día de atención");
      return;
    }
    try {
      await Promise.all([
        apiClient.actualizarConfiguracion(sedeId, "horario_inicio", configEdit.horario_inicio),
        apiClient.actualizarConfiguracion(sedeId, "horario_fin", configEdit.horario_fin),
        apiClient.actualizarConfiguracion(sedeId, "dias_atencion", configEdit.dias_atencion, "JSON"),
      ]);
      await cargarConfig();
      setEditandoConfig(false);
      toast.success("Horario y días actualizados correctamente");
    } catch (e: any) { toast.error(e?.message || "Error al guardar"); }
  }

  // ── Historial (31 días) ──
  const cargarHistorial = useCallback(async () => {
    if (!sedeId) return;
    setCargandoHistorial(true);
    try {
      const res = await apiClient.getHistorial(sedeId);
      setHistorial(res?.data || []);
    } catch { setHistorial([]); }
    finally { setCargandoHistorial(false); }
  }, [sedeId]);

  useEffect(() => { if (tab === "historial" && sedeId) cargarHistorial(); }, [tab, sedeId, cargarHistorial]);

  // ── Turnos del día ──
  const cargarTurnosHoy = useCallback(async () => {
    if (!sedeId) return;
    setCargandoTurnosHoy(true);
    try {
      const res = await apiClient.getTurnosHoy(sedeId);
      setTurnosHoy(res?.data || []);
    } catch { setTurnosHoy([]); }
    finally { setCargandoTurnosHoy(false); }
  }, [sedeId]);

  useEffect(() => { if (tab === "turnos" && sedeId) cargarTurnosHoy(); }, [tab, sedeId, cargarTurnosHoy]);

  async function borrarHistorial() {
    const ok = await confirm({
      title: "Borrar historial",
      message: "¿Eliminar todos los turnos completados, cancelados y ausentes del historial? Esta acción no se puede deshacer.",
      confirmLabel: "Borrar historial",
      variant: "danger",
    });
    if (!ok) return;
    setCargandoHistorial(true);
    try {
      const res = await apiClient.borrarHistorial(sedeId);
      toast.success(`Historial borrado — ${res?.data?.eliminados ?? "varios"} turnos eliminados`);
    } catch (e: any) { toast.error(e?.message || "Error al borrar historial"); }
    finally { setCargandoHistorial(false); }
  }

  // ── Analíticas (SUPERADMIN) ──
  const cargarAnaliticas = useCallback(async () => {
    if (!sedeId || !esSuperAdmin) return;
    setCargandoAnaliticas(true);
    try {
      const res = await apiClient.getAnaliticas(sedeId);
      setAnaliticas(res?.data || null);
    } catch { }
    finally { setCargandoAnaliticas(false); }
  }, [sedeId, esSuperAdmin]);

  useEffect(() => { if (tab === "analiticas" && sedeId) cargarAnaliticas(); }, [tab, sedeId, cargarAnaliticas]);

  async function handleLogout() {
    const ok = await confirm({ title: "Cerrar sesión", message: "¿Desea cerrar la sesión?", confirmLabel: "Cerrar sesión", variant: "danger" });
    if (!ok) return;
    logout(); localStorage.clear(); router.push("/login");
  }

  const frontendUrl = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

  // Evitar flash de rol incorrecto durante hidratación
  if (!mounted) {
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center">
        <div className="animate-spin rounded-full h-14 w-14 border-4 border-purple-600 border-t-transparent" />
      </div>
    );
  }

  // ── Tabs según rol ──
  const TABS_BASE: { id: Tab; label: string; icon: string }[] = [
    { id: "dashboard", label: "Dashboard", icon: "📊" },
    { id: "turnos", label: "Turnos del día", icon: "🎫" },
    { id: "tv", label: "Pantalla TV", icon: "📺" },
    { id: "consultorios", label: "Consultorios", icon: "🩺" },
    { id: "modulos", label: "Módulos", icon: "🖥️" },
    { id: "usuarios", label: "Usuarios", icon: "👥" },
    { id: "historial", label: "Historial", icon: "📋" },
    { id: "config", label: "Configuración", icon: "⚙️" },
  ];
  const TABS_SUPERADMIN: { id: Tab; label: string; icon: string }[] = [
    { id: "sedes", label: "Sedes", icon: "🏥" },
    { id: "analiticas", label: "Analíticas", icon: "📈" },
  ];
  const TABS = esSuperAdmin ? [...TABS_BASE, ...TABS_SUPERADMIN] : TABS_BASE;

  return (
    <div className="min-h-screen bg-transparent">
      {/* ── Header ── */}
      <div className="bg-white shadow-sm px-6 py-4">
        <div className="w-full flex justify-between items-center">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-icon.svg" alt="Clínica Piedecuesta" className="h-10 w-auto" />
            <div>
              <h1 className="text-xl font-bold text-gray-900">
                {esSuperAdmin ? "Panel Superadministrador" : "Panel Coordinador"}
              </h1>
              <p className="text-xs text-gray-500">Clínica Piedecuesta · Fila Digital · {esSuperAdmin ? "Superadmin" : "Coordinador de sede"}</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right hidden md:block">
              <p className="font-semibold text-gray-700 text-sm">{usuario?.nombre || "Admin"}</p>
              <p className="text-xs text-gray-400">{miRol}</p>
            </div>
            <button onClick={handleLogout} className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-semibold transition">
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="bg-white border-b shadow-sm">
        <div className="w-full flex overflow-x-auto">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-5 py-4 font-semibold text-sm whitespace-nowrap border-b-2 transition ${tab === t.id ? "border-purple-600 text-purple-600" : "border-transparent text-gray-500 hover:text-gray-800"}`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="w-full p-6">
        {error && (
          <div className="bg-red-50 border-l-4 border-red-500 p-4 mb-6 rounded-xl text-red-700 text-sm">⚠️ {error}</div>
        )}

        {/* ── DASHBOARD ── */}
        {tab === "dashboard" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">Resumen del día</h2>
              <button onClick={cargarDashboard} className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-semibold">🔄 Actualizar</button>
            </div>

            {cargandoDash ? (
              <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-10 w-10 border-4 border-purple-600 border-t-transparent" /></div>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
                  {[
                    { label: "Total turnos", valor: stats?.totalTurnos ?? 0, color: "text-blue-600", bg: "bg-blue-50" },
                    { label: "Completados", valor: stats?.completados ?? 0, color: "text-green-600", bg: "bg-green-50" },
                    { label: "En espera", valor: stats?.enEspera ?? 0, color: "text-yellow-600", bg: "bg-yellow-50" },
                    { label: "No se presentaron", valor: stats?.noShows ?? 0, color: "text-red-600", bg: "bg-red-50" },
                    { label: "Tiempo promedio", valor: `${stats?.tiempoPromedioMinutos ?? 0}m`, color: "text-purple-600", bg: "bg-purple-50" },
                  ].map((k) => (
                    <div key={k.label} className={`${k.bg} rounded-2xl p-5 text-center`}>
                      <p className="text-xs text-gray-500 font-medium mb-1">{k.label}</p>
                      <p className={`text-3xl font-bold ${k.color}`}>{k.valor}</p>
                    </div>
                  ))}
                </div>

                {(stats?.pacientesEnEsperaLarga ?? 0) > 0 && (
                  <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex items-center gap-3">
                    <span className="text-2xl">⚠️</span>
                    <p className="text-red-700 font-semibold text-sm">
                      {stats.pacientesEnEsperaLarga} paciente(s) llevan más de 20 minutos esperando
                    </p>
                  </div>
                )}

                {esSuperAdmin ? (
                  <>
                    <h3 className="text-base font-bold text-gray-700 mb-4">Accesos rápidos</h3>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      {[
                        { href: "/admisiones", icon: "🏪", title: "Panel Admisiones", desc: "Gestionar cola de espera" },
                        { href: "/consultorio", icon: "🩺", title: "Panel Consultorio", desc: "Atender pacientes" },
                        { href: "/paciente", icon: "🎫", title: "Registro manual", desc: "Generar turno manual" },
                        { href: "#", icon: "📺", title: "Pantalla TV", desc: "Gestionar sesiones", onClick: () => setTab("tv") },
                      ].map((item) => (
                        <a key={item.title} href={item.href}
                          onClick={item.onClick ? (e) => { e.preventDefault(); item.onClick!(); } : undefined}
                          className="bg-white rounded-2xl border border-slate-200/70 shadow-sm p-6 flex items-center gap-4 hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer"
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
                ) : (
                  <>
                    {/* Bienvenida del coordinador */}
                    <div className="relative overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-6 md:p-8 mb-6">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/logo-icon.svg"
                        alt=""
                        aria-hidden="true"
                        className="hidden sm:block absolute right-8 top-1/2 -translate-y-1/2 h-20 md:h-24 w-auto opacity-[0.14] select-none pointer-events-none"
                      />
                      <p className="text-blue-600 text-xs font-bold uppercase tracking-widest">Panel de coordinación</p>
                      <h3 className="text-xl md:text-2xl font-black text-gray-800 mt-1">Bienvenido a Fila Digital</h3>
                      <p className="text-gray-600 mt-2 max-w-2xl text-sm md:text-base leading-relaxed">
                        Coordina la atención de tus pacientes en tiempo real: organiza la fila, asigna
                        consultorios, supervisa los tiempos de espera y mantén todo bajo control desde un solo lugar.
                      </p>
                    </div>

                    {/* Beneficios de la plataforma */}
                    <h3 className="text-base font-bold text-gray-700 mb-4">¿Qué puedes hacer con la plataforma?</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {[
                        { icon: "⚡", title: "Todo en tiempo real", desc: "Turnos, llamados y pantallas se actualizan al instante para todo el equipo.", cls: "bg-blue-50 border-blue-100" },
                        { icon: "📺", title: "Pantallas para sala", desc: "Genera enlaces de pantalla TV con llamado por sonido y código de turno.", cls: "bg-indigo-50 border-indigo-100" },
                        { icon: "🎫", title: "Turnos por QR", desc: "Los pacientes piden su turno escaneando un código, sin filas en recepción.", cls: "bg-emerald-50 border-emerald-100" },
                        { icon: "🩺", title: "Admisión y consultorios", desc: "Un paciente a la vez por módulo y consultorio: sin sobrecupos ni confusiones.", cls: "bg-teal-50 border-teal-100" },
                        { icon: "📊", title: "Indicadores del día", desc: "Mide tiempos de espera y atención, ausencias y desempeño en vivo.", cls: "bg-violet-50 border-violet-100" },
                        { icon: "🔒", title: "Trazabilidad total", desc: "Cada cambio queda registrado para auditoría y cumplimiento.", cls: "bg-amber-50 border-amber-100" },
                      ].map((b) => (
                        <div key={b.title} className="bg-white rounded-2xl border border-slate-200/70 shadow-sm p-5 hover:shadow-md hover:-translate-y-0.5 transition">
                          <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-2xl border mb-3 ${b.cls}`}>{b.icon}</div>
                          <p className="font-bold text-gray-800">{b.title}</p>
                          <p className="text-sm text-gray-500 mt-1 leading-relaxed">{b.desc}</p>
                        </div>
                      ))}
                    </div>

                    {/* Primeros pasos */}
                    <div className="mt-6 bg-white rounded-2xl border border-slate-200/70 shadow-sm p-6">
                      <h3 className="text-base font-bold text-gray-700 mb-4">Primeros pasos</h3>
                      <ol className="space-y-3">
                        {[
                          "Revisa los módulos de admisión y los consultorios en sus pestañas.",
                          "Asigna un médico a cada consultorio y un auxiliar a cada módulo.",
                          "Genera el código QR para pacientes (pestaña Configuración) y colócalo en recepción.",
                          "Crea una pantalla TV para la sala de espera (pestaña Pantalla TV).",
                        ].map((paso, i) => (
                          <li key={i} className="flex gap-3 items-start">
                            <span className="shrink-0 w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center mt-0.5">{i + 1}</span>
                            <span className="text-sm text-gray-600 leading-relaxed">{paso}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}

        {/* ── TURNOS DEL DÍA ── */}
        {tab === "turnos" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Turnos de hoy ({turnosHoy.length})</h2>
                <p className="text-sm text-gray-500 mt-0.5">{new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
              </div>
              <button onClick={cargarTurnosHoy} disabled={cargandoTurnosHoy} className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-semibold">🔄 Actualizar</button>
            </div>

            {cargandoTurnosHoy ? (
              <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-10 w-10 border-4 border-purple-600 border-t-transparent" /></div>
            ) : turnosHoy.length === 0 ? (
              <div className="bg-white rounded-2xl shadow p-16 text-center text-gray-400">
                <p className="text-5xl mb-4">📭</p>
                <p className="text-lg">No hay turnos registrados hoy</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl shadow overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      {["Turno", "Paciente", "Documento", "Servicio", "Destino", "Estado", "Espera", "Atención", "Hora"].map((h) => (
                        <th key={h} className="px-3 py-3 text-left font-semibold text-gray-600 text-xs uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {turnosHoy.map((t: any) => (
                      <tr key={t.id} className="hover:bg-gray-50 transition">
                        <td className="px-3 py-3 font-mono font-bold text-blue-700 whitespace-nowrap">
                          {t.codigo_turno}
                          {t.es_prioritario && <span className="ml-1 text-yellow-500 text-xs">⭐</span>}
                        </td>
                        <td className="px-3 py-3 text-gray-800 text-xs font-semibold">{t.paciente?.nombre || "—"}</td>
                        <td className="px-3 py-3 text-gray-400 text-xs font-mono">{t.paciente?.documento || "—"}</td>
                        <td className="px-3 py-3 text-gray-500 text-xs max-w-[130px] truncate">{t.tipo_servicio || "—"}</td>
                        <td className="px-3 py-3 text-gray-600 text-xs">{t.destino || "—"}</td>
                        <td className="px-3 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${ESTADO_COLORES[t.estado] || "bg-gray-100 text-gray-500"}`}>
                            {ESTADO_LABELS[t.estado] || t.estado?.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-gray-500 text-xs">{t.tiempo_espera_min != null ? `${t.tiempo_espera_min}m` : "—"}</td>
                        <td className="px-3 py-3 text-gray-500 text-xs">{t.tiempo_atencion_min != null ? `${t.tiempo_atencion_min}m` : "—"}</td>
                        <td className="px-3 py-3 text-gray-400 text-xs whitespace-nowrap">
                          {new Date(t.creado_en).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── TV ── */}
        {tab === "tv" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">Gestión de pantalla TV</h2>
              <button onClick={crearSesionTV} disabled={cargandoTv}
                className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-semibold disabled:opacity-50 transition">
                {cargandoTv ? "Creando..." : "➕ Nueva sesión TV"}
              </button>
            </div>

            {tvCreada && (() => {
              const urlTV = `${frontendUrl}/tv/${tvCreada.token}`;
              return (
                <div className="bg-green-50 border-2 border-green-400 rounded-2xl p-6 mb-6">
                  <h3 className="font-bold text-green-800 text-lg mb-2">✅ Sesión TV creada</h3>
                  <p className="text-sm text-gray-600 mb-3">Abra esta URL en el televisor de la sala de espera:</p>
                  <div className="bg-white rounded-xl p-4 border border-green-200 flex items-center gap-3 mb-3">
                    <p className="font-mono text-sm text-gray-800 flex-1 break-all">{urlTV}</p>
                    <button onClick={() => copiarUrl(urlTV, "nueva")} className="shrink-0 bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-green-700 transition">
                      {urlCopiada === "nueva" ? "✓ Copiado" : "📋 Copiar"}
                    </button>
                  </div>
                  <a href={urlTV} target="_blank" rel="noopener noreferrer" className="text-blue-600 text-sm font-semibold hover:underline">Abrir pantalla TV →</a>
                </div>
              );
            })()}

            <div className="bg-white rounded-2xl shadow overflow-hidden">
              <div className="px-6 py-4 bg-gray-50 border-b flex justify-between items-center">
                <h3 className="font-bold text-gray-800">Sesiones configuradas</h3>
                <button onClick={cargarSesionesTv} className="text-blue-600 text-sm font-semibold hover:text-blue-700">🔄 Actualizar</button>
              </div>

              {cargandoTv ? (
                <div className="flex justify-center py-10"><div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-600 border-t-transparent" /></div>
              ) : sesionesTv.length === 0 ? (
                <div className="p-12 text-center text-gray-400">
                  <p className="text-3xl mb-2">📺</p>
                  <p>No hay sesiones TV configuradas</p>
                </div>
              ) : (
                <div className="divide-y">
                  {sesionesTv.map((s: any) => {
                    const tvUrl = `${frontendUrl}/tv/${s.token}`;
                    return (
                      <div key={s.id} className="px-6 py-4 flex items-center gap-4">
                        <div className={`w-3 h-3 rounded-full shrink-0 ${s.activo ? "bg-green-500 animate-pulse" : "bg-gray-300"}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className="font-mono text-xs text-gray-600">{s.token.substring(0, 16)}…</span>
                            <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${s.activo ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                              {s.estado || (s.activo ? "Activa" : "Inactiva")}
                            </span>
                          </div>
                          <p className="text-xs text-gray-400">Creada: {new Date(s.creado_en).toLocaleString("es-CO")}</p>
                        </div>
                        <div className="flex gap-2 shrink-0">
                          {s.activo && (
                            <button onClick={() => copiarUrl(tvUrl, s.id)} className="text-xs bg-blue-100 text-blue-700 px-3 py-1.5 rounded-lg font-semibold hover:bg-blue-200 transition">
                              {urlCopiada === s.id ? "✓ Copiado" : "📋 Copiar URL"}
                            </button>
                          )}
                          <button onClick={() => eliminarSesionTV(s.token)} className="text-xs bg-red-100 text-red-700 px-3 py-1.5 rounded-lg font-semibold hover:bg-red-200 transition">
                            🗑 Eliminar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ── Videos de anuncios ── */}
            <div className="mt-6 bg-white rounded-2xl shadow overflow-hidden">
              <div className="px-6 py-4 bg-gray-50 border-b flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-gray-800">📽️ Videos de anuncios</h3>
                  <p className="text-xs text-gray-500 mt-0.5">Se reproducen en bucle en la mini-pantalla de la TV de la sala de espera</p>
                </div>
                <button onClick={cargarVideos} className="text-blue-600 text-sm font-semibold hover:text-blue-700">🔄 Actualizar</button>
              </div>

              <form onSubmit={subirVideoAnuncio} className="px-6 py-4 border-b bg-blue-50/40">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Título del anuncio</label>
                    <input
                      type="text"
                      value={tituloVideo}
                      onChange={(e) => setTituloVideo(e.target.value)}
                      maxLength={120}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                      placeholder="Ej: Campaña de vacunación"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Archivo (MP4/WebM, máx. 100 MB)</label>
                    <input
                      id="input-video-anuncio"
                      type="file"
                      accept="video/mp4,video/webm,video/ogg"
                      onChange={(e) => setArchivoVideo(e.target.files?.[0] || null)}
                      className="w-full text-sm text-gray-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-blue-100 file:text-blue-700 file:text-sm file:font-semibold hover:file:bg-blue-200 file:cursor-pointer"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={subiendoVideo || !archivoVideo}
                    className="px-5 py-2 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700 disabled:opacity-50 transition"
                  >
                    {subiendoVideo ? "Subiendo..." : "⬆️ Subir video"}
                  </button>
                </div>
              </form>

              {cargandoVideos ? (
                <div className="flex justify-center py-10"><div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-600 border-t-transparent" /></div>
              ) : videos.length === 0 ? (
                <div className="p-10 text-center text-gray-400">
                  <p className="text-3xl mb-2">📽️</p>
                  <p>No hay videos de anuncios. Suba el primero con el formulario de arriba.</p>
                </div>
              ) : (
                <div className="divide-y">
                  {videos.map((v: any) => (
                    <div key={v.id} className="px-6 py-4 flex items-center gap-4">
                      <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center text-lg shrink-0">🎬</div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-gray-800 text-sm truncate">{v.titulo}</p>
                        <p className="text-xs text-gray-400">
                          {v.tamano_mb} MB · {new Date(v.creado_en).toLocaleString("es-CO")}
                          {v.subido_por ? ` · Subido por ${v.subido_por}` : ""}
                        </p>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <a
                          href={`${apiUrl}${v.url}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs bg-gray-100 text-gray-700 px-3 py-1.5 rounded-lg font-semibold hover:bg-gray-200 transition"
                        >
                          ▶ Ver
                        </a>
                        <button
                          onClick={() => eliminarVideoAnuncio(v.id, v.titulo)}
                          className="text-xs bg-red-100 text-red-700 px-3 py-1.5 rounded-lg font-semibold hover:bg-red-200 transition"
                        >
                          🗑 Eliminar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6 bg-blue-50 rounded-2xl p-5 border border-blue-200">
              <h3 className="font-bold text-blue-800 mb-2">Cómo configurar la pantalla TV</h3>
              <ol className="text-sm text-blue-700 space-y-1 list-decimal list-inside">
                <li>Cree una nueva sesión TV con el botón de arriba</li>
                <li>Copie la URL generada</li>
                <li>En el televisor, abra el navegador y pegue la URL</li>
                <li>Active el modo pantalla completa</li>
                <li>La pantalla se actualiza en tiempo real vía WebSocket</li>
                <li>Los videos de anuncios se reproducen en la esquina de la pantalla, en silencio</li>
              </ol>
            </div>
          </div>
        )}

        {/* ── SEDES (solo SUPERADMIN) ── */}
        {tab === "sedes" && esSuperAdmin && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Sedes de la Clínica Piedecuesta</h2>
                <p className="text-sm text-gray-500 mt-0.5">Cada sede tiene sus propios usuarios, módulos, consultorios, turnos y pantalla TV — los datos no se mezclan entre sedes.</p>
              </div>
              <div className="flex gap-3 shrink-0">
                <button onClick={cargarSedes} className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 text-sm font-semibold transition">🔄 Actualizar</button>
                <button onClick={() => setMostrarCrearSede((v) => !v)} className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-semibold transition">
                  ➕ Nueva sede
                </button>
              </div>
            </div>

            {mostrarCrearSede && (
              <form onSubmit={crearSedeNueva} className="bg-white rounded-2xl shadow p-6 mb-6 border-2 border-purple-200">
                <h3 className="font-bold text-gray-800 mb-4">Nueva sede</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Nombre *</label>
                    <input type="text" required value={nuevaSede.nombre} onChange={(e) => setNuevaSede({ ...nuevaSede, nombre: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="Ej: Clínica Piedecuesta — Sede Norte" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Dirección</label>
                    <input type="text" value={nuevaSede.direccion} onChange={(e) => setNuevaSede({ ...nuevaSede, direccion: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="Calle 1 # 2-34" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Ciudad</label>
                    <input type="text" value={nuevaSede.ciudad} onChange={(e) => setNuevaSede({ ...nuevaSede, ciudad: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="Piedecuesta" />
                  </div>
                </div>
                <div className="flex gap-3">
                  <button type="submit" disabled={creandoSede} className="px-5 py-2 bg-purple-600 text-white rounded-lg font-semibold text-sm hover:bg-purple-700 disabled:opacity-50 transition">
                    {creandoSede ? "Creando..." : "Crear sede"}
                  </button>
                  <button type="button" onClick={() => setMostrarCrearSede(false)} className="px-5 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition">Cancelar</button>
                </div>
              </form>
            )}

            {cargandoSedes ? (
              <div className="flex justify-center py-10"><div className="animate-spin rounded-full h-8 w-8 border-4 border-purple-600 border-t-transparent" /></div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {sedes.map((s: any) => (
                  <div key={s.id} className={`bg-white rounded-2xl shadow p-5 border-2 ${s.id === sedeId ? "border-purple-300" : "border-gray-100"}`}>
                    <div className="flex items-start justify-between mb-2">
                      <h3 className="font-bold text-gray-900">{s.nombre}</h3>
                      {s.id === sedeId && (
                        <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full font-semibold shrink-0">Mi sede</span>
                      )}
                    </div>
                    {(s.direccion || s.ciudad) && (
                      <p className="text-xs text-gray-500 mb-3">{[s.direccion, s.ciudad].filter(Boolean).join(" · ")}</p>
                    )}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="bg-gray-50 rounded-lg py-2">
                        <p className="text-lg font-bold text-gray-800">{s.usuarios}</p>
                        <p className="text-[10px] text-gray-400 uppercase">Usuarios</p>
                      </div>
                      <div className="bg-gray-50 rounded-lg py-2">
                        <p className="text-lg font-bold text-gray-800">{s.modulos}</p>
                        <p className="text-[10px] text-gray-400 uppercase">Módulos</p>
                      </div>
                      <div className="bg-gray-50 rounded-lg py-2">
                        <p className="text-lg font-bold text-gray-800">{s.consultorios}</p>
                        <p className="text-[10px] text-gray-400 uppercase">Consultorios</p>
                      </div>
                    </div>
                    <p className="text-[10px] text-gray-400 mt-3">Creada: {new Date(s.creado_en).toLocaleDateString("es-CO")}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 bg-purple-50 rounded-2xl p-5 border border-purple-200">
              <h3 className="font-bold text-purple-800 mb-2">Cómo poner en marcha una sede nueva</h3>
              <ol className="text-sm text-purple-700 space-y-1 list-decimal list-inside">
                <li>Cree la sede con el botón &quot;Nueva sede&quot;</li>
                <li>En <b>Usuarios</b>, cree el coordinador y el personal seleccionando la sede nueva</li>
                <li>El coordinador de esa sede inicia sesión y crea sus módulos, consultorios y pantalla TV</li>
                <li>Cada sede solo ve y gestiona su propia información</li>
              </ol>
            </div>
          </div>
        )}

        {/* ── CONSULTORIOS ── */}
        {tab === "consultorios" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">Gestión de consultorios</h2>
              <div className="flex gap-3">
                <button onClick={cargarConsultorios} className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 text-sm font-semibold transition">🔄 Actualizar</button>
                <button onClick={() => setMostrarCrearConsultorio((v) => !v)} className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-semibold transition">
                  ➕ Nuevo consultorio
                </button>
              </div>
            </div>

            {mostrarCrearConsultorio && (
              <form onSubmit={crearConsultorio} className="bg-white rounded-2xl shadow p-6 mb-6 border-2 border-purple-200">
                <h3 className="font-bold text-gray-800 mb-4">Nuevo consultorio</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Nombre *</label>
                    <input type="text" required value={nuevoConsultorio.nombre} onChange={(e) => setNuevoConsultorio({ ...nuevoConsultorio, nombre: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="Ej: Consultorio 1" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Especialidad</label>
                    <input type="text" value={nuevoConsultorio.especialidad} onChange={(e) => setNuevoConsultorio({ ...nuevoConsultorio, especialidad: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="Ej: Medicina general" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Profesional</label>
                    <input type="text" value={nuevoConsultorio.profesional} onChange={(e) => setNuevoConsultorio({ ...nuevoConsultorio, profesional: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="Nombre del médico (opcional)" />
                  </div>
                </div>
                <div className="flex gap-3">
                  <button type="submit" disabled={asignandoConsultorio === "nuevo"} className="px-5 py-2 bg-purple-600 text-white rounded-lg font-semibold text-sm hover:bg-purple-700 disabled:opacity-50 transition">
                    {asignandoConsultorio === "nuevo" ? "Creando..." : "Crear consultorio"}
                  </button>
                  <button type="button" onClick={() => setMostrarCrearConsultorio(false)} className="px-5 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition">Cancelar</button>
                </div>
              </form>
            )}

            {cargandoConsultorios ? (
              <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-10 w-10 border-4 border-purple-600 border-t-transparent" /></div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {consultorios.length === 0 ? (
                  <div className="md:col-span-2 bg-white rounded-2xl shadow p-12 text-center text-gray-400">
                    <p className="text-4xl mb-3">🩺</p>
                    <p>No hay consultorios configurados</p>
                  </div>
                ) : (
                  consultorios.map((c: any) => {
                    const estado = c.estado || "ACTIVO";
                    const esActivo = estado === "ACTIVO";
                    return (
                      <div key={c.id} className="bg-white rounded-2xl shadow p-5 border border-gray-100">
                        <div className="flex items-start justify-between mb-3">
                          <div>
                            <h3 className="font-bold text-gray-800">{c.nombre}</h3>
                            {c.especialidad && <p className="text-xs text-gray-500 mt-0.5">{c.especialidad}</p>}
                            {c.codigo && <p className="text-xs text-gray-400 font-mono mt-0.5">Código: {c.codigo}</p>}
                          </div>
                          <div className="flex items-center gap-2">
                            <button onClick={() => toggleEstadoConsultorio(c.id, estado)}
                              className={`text-xs px-3 py-1.5 rounded-full font-bold transition ${esActivo ? "bg-green-100 text-green-700 hover:bg-green-200" : "bg-gray-100 text-gray-500 hover:bg-gray-200"}`}>
                              {esActivo ? "● Activo" : "○ Pausado"}
                            </button>
                            <button onClick={() => eliminarConsultorio(c.id, c.nombre)} className="text-xs text-red-500 hover:text-red-700 hover:bg-red-50 px-2 py-1.5 rounded transition">
                              🗑
                            </button>
                          </div>
                        </div>

                        {c.usuario ? (
                          <div className="bg-green-50 rounded-xl p-3 mb-3 flex items-center gap-3">
                            <span className="text-2xl">👨‍⚕️</span>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-gray-800 text-sm">{c.usuario.nombre || c.profesional}</p>
                              <p className="text-xs text-gray-400 font-mono truncate">{c.usuario.email}</p>
                            </div>
                            <button onClick={() => asignarMedico(c.id, null)} disabled={asignandoConsultorio === c.id} className="text-xs text-red-600 hover:text-red-800 font-semibold shrink-0 disabled:opacity-50">
                              {asignandoConsultorio === c.id ? "..." : "Quitar"}
                            </button>
                          </div>
                        ) : (
                          <div className="bg-gray-50 rounded-xl p-3 mb-3 text-center text-gray-400 text-sm">Sin médico asignado</div>
                        )}

                        <div>
                          <label className="block text-xs font-semibold text-gray-600 mb-1">Asignar médico:</label>
                          <select defaultValue="" disabled={asignandoConsultorio === c.id}
                            onChange={(e) => { if (e.target.value) asignarMedico(c.id, e.target.value); e.target.value = ""; }}
                            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:opacity-50"
                          >
                            <option value="">— Seleccionar médico —</option>
                            {medicosDisponibles.map((m: any) => (
                              <option key={m.id} value={m.id}>{m.nombre}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* ── MÓDULOS ── */}
        {tab === "modulos" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Módulos de admisiones</h2>
                <p className="text-sm text-gray-500 mt-0.5">Los módulos se numeran automáticamente (Módulo 1, 2, 3…)</p>
              </div>
              <div className="flex gap-3">
                <button onClick={cargarModulos} className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 text-sm font-semibold transition">🔄 Actualizar</button>
                <button onClick={crearModulo} disabled={creandoModulo} className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-semibold disabled:opacity-50 transition">
                  {creandoModulo ? "Creando..." : "➕ Nuevo módulo"}
                </button>
              </div>
            </div>

            {cargandoModulos ? (
              <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-10 w-10 border-4 border-purple-600 border-t-transparent" /></div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {modulos.length === 0 ? (
                  <div className="md:col-span-3 bg-white rounded-2xl shadow p-12 text-center text-gray-400">
                    <p className="text-4xl mb-3">🖥️</p>
                    <p>No hay módulos configurados</p>
                    <p className="text-sm mt-1">Cree el primero con el botón de arriba</p>
                  </div>
                ) : (
                  modulos.map((m: any) => {
                    const activo = m.estado === "ACTIVO";
                    return (
                      <div key={m.id} className={`bg-white rounded-2xl shadow p-6 border-2 ${activo ? "border-green-300" : "border-gray-200"}`}>
                        <div className="flex justify-between items-start mb-4">
                          <div>
                            <h3 className="text-xl font-bold text-gray-900">{m.nombre}</h3>
                            <p className="text-xs text-gray-400 mt-0.5">Módulo #{m.numero}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`px-3 py-1 rounded-full text-xs font-bold ${activo ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                              {activo ? "● Activo" : "○ Cerrado"}
                            </span>
                            <button onClick={() => eliminarModulo(m.id, m.nombre)} className="text-red-400 hover:text-red-600 text-sm transition">🗑</button>
                          </div>
                        </div>
                        {m.turno_actual && (
                          <div className="bg-blue-50 rounded-xl p-3 mb-3 border border-blue-100">
                            <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">Atendiendo</p>
                            <p className="font-bold text-blue-700 font-mono">{m.turno_actual.codigo_turno}</p>
                          </div>
                        )}
                        <button onClick={() => toggleEstadoModulo(m.id, m.estado)}
                          className={`w-full py-2.5 rounded-xl font-semibold text-sm transition border ${activo ? "border-orange-300 text-orange-600 hover:bg-orange-50" : "border-green-300 text-green-600 hover:bg-green-50"}`}>
                          {activo ? "⏸ Cerrar módulo" : "▶ Activar módulo"}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* ── USUARIOS ── */}
        {tab === "usuarios" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">Usuarios del sistema</h2>
              <div className="flex gap-3">
                <button onClick={cargarUsuarios} className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 text-sm font-semibold transition">🔄 Actualizar</button>
                <button onClick={() => setMostrarCrearUsuario((v) => !v)} className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-semibold transition">
                  ➕ Nuevo usuario
                </button>
              </div>
            </div>

            {passwordTemporal && (
              <div className="bg-green-50 border-2 border-green-400 rounded-2xl p-5 mb-5">
                <p className="font-bold text-green-800 mb-2">✅ Contraseña reseteada</p>
                <div className="flex items-center gap-3">
                  <code className="bg-white border border-green-300 rounded-lg px-4 py-2 text-lg font-mono font-bold text-gray-900">{passwordTemporal.pass}</code>
                  <button onClick={() => navigator.clipboard.writeText(passwordTemporal.pass)} className="text-xs bg-green-600 text-white px-3 py-2 rounded-lg font-semibold hover:bg-green-700">📋 Copiar</button>
                  <button onClick={() => setPasswordTemporal(null)} className="text-xs text-gray-400 hover:text-gray-600 ml-auto">✕ Cerrar</button>
                </div>
              </div>
            )}

            {mostrarCrearUsuario && (
              <form onSubmit={crearUsuario} className="bg-white rounded-2xl shadow p-6 mb-6 border-2 border-purple-200">
                <h3 className="font-bold text-gray-800 mb-4">Nuevo usuario</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Nombre completo *</label>
                    <input type="text" required value={nuevoUsuario.nombre} onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, nombre: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="Dr. Juan Pérez" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Correo *</label>
                    <input type="email" required value={nuevoUsuario.email} onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, email: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="usuario@clinicapiedecuesta.com" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Contraseña inicial *</label>
                    <input type="text" required value={nuevoUsuario.password} onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, password: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" placeholder="Mínimo 8 caracteres" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Rol *</label>
                    <select value={nuevoUsuario.rol_nombre} onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, rol_nombre: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                    >
                      <option value="ADMISIONES">Admisiones</option>
                      <option value="CONSULTORIO">Consultorio / Médico</option>
                      <option value="COORDINADOR_SEDE">Coordinador de sede</option>
                    </select>
                  </div>
                  {esSuperAdmin && sedes.length > 1 && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Sede</label>
                      <select value={nuevoUsuario.sede_id} onChange={(e) => setNuevoUsuario({ ...nuevoUsuario, sede_id: e.target.value })}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                      >
                        <option value="">Mi sede actual</option>
                        {sedes.map((s: any) => (
                          <option key={s.id} value={s.id}>{s.nombre}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                <div className="flex gap-3">
                  <button type="submit" disabled={accionandoUsuario === "nuevo"} className="px-5 py-2 bg-purple-600 text-white rounded-lg font-semibold text-sm hover:bg-purple-700 disabled:opacity-50 transition">
                    {accionandoUsuario === "nuevo" ? "Creando..." : "Crear usuario"}
                  </button>
                  <button type="button" onClick={() => setMostrarCrearUsuario(false)} className="px-5 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition">Cancelar</button>
                </div>
              </form>
            )}

            <div className="bg-white rounded-2xl shadow overflow-hidden">
              {cargandoUsuarios ? (
                <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-4 border-purple-600 border-t-transparent" /></div>
              ) : usuarios.length === 0 ? (
                <div className="p-12 text-center text-gray-400">
                  <p className="text-3xl mb-2">👥</p>
                  <p>No hay usuarios registrados</p>
                </div>
              ) : (
                <div className="divide-y">
                  {usuarios.map((u: any) => {
                    const rolInfo = u.sedeRoles?.[0];
                    const rolNombre = rolInfo?.rol?.nombre || rolInfo?.rol || "Sin rol";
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
                          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                            <p className="font-semibold text-gray-900 text-sm">{u.nombre}</p>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${ROL_COLOR[rolNombre] || "bg-gray-100 text-gray-500"}`}>{rolNombre}</span>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${u.estado === "ACTIVO" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>{u.estado}</span>
                          </div>
                          <p className="text-xs text-gray-400 font-mono">{u.email}</p>
                        </div>
                        <div className="flex gap-2 shrink-0 flex-wrap justify-end">
                          <button onClick={() => toggleEstadoUsuario(u)} disabled={accionandoUsuario === u.id}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition disabled:opacity-50 ${u.estado === "ACTIVO" ? "bg-orange-100 text-orange-700 hover:bg-orange-200" : "bg-green-100 text-green-700 hover:bg-green-200"}`}>
                            {accionandoUsuario === u.id ? "..." : u.estado === "ACTIVO" ? "Desactivar" : "Activar"}
                          </button>
                          <button onClick={() => resetarPassword(u)} disabled={accionandoUsuario === u.id}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-600 hover:bg-gray-200 transition disabled:opacity-50">
                            🔑 Reset
                          </button>
                          {esSuperAdmin && (
                            <button onClick={() => eliminarUsuario(u)} disabled={accionandoUsuario === u.id}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-100 text-red-700 hover:bg-red-200 transition disabled:opacity-50">
                              🗑 Eliminar
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── HISTORIAL ── */}
        {tab === "historial" && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Historial ({historial.length} turnos)</h2>
                <p className="text-sm text-gray-500 mt-0.5">
                  Últimos 31 días · Los turnos se eliminan automáticamente al cumplir 31 días
                </p>
              </div>
              <div className="flex gap-3">
                <button onClick={cargarHistorial} disabled={cargandoHistorial}
                  className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 text-sm font-semibold transition">
                  🔄 Actualizar
                </button>
                {esSuperAdmin && (
                  <button onClick={borrarHistorial} disabled={cargandoHistorial}
                    className="px-5 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-semibold disabled:opacity-50 transition">
                    🗑 Borrar historial
                  </button>
                )}
              </div>
            </div>

            {cargandoHistorial ? (
              <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-10 w-10 border-4 border-purple-600 border-t-transparent" /></div>
            ) : historial.length === 0 ? (
              <div className="bg-white rounded-2xl shadow p-12 text-center text-gray-400">
                <p className="text-4xl mb-3">📋</p>
                <p className="text-lg">No hay turnos en el historial</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl shadow overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      {["Turno", "Paciente", "Documento", "Servicio", "Destino", "Estado", "Espera", "Atención", "Fecha y hora"].map((h) => (
                        <th key={h} className="px-3 py-3 text-left font-semibold text-gray-600 text-xs uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {historial.map((t: any) => (
                      <tr key={t.id} className="hover:bg-gray-50 transition">
                        <td className="px-3 py-3 font-mono font-bold text-blue-700 whitespace-nowrap">
                          {t.codigo_turno}
                          {t.es_prioritario && <span className="ml-1 text-yellow-500 text-xs">⭐</span>}
                        </td>
                        <td className="px-3 py-3 text-gray-800 text-xs font-semibold max-w-[140px] truncate">{t.paciente?.nombre || "—"}</td>
                        <td className="px-3 py-3 text-gray-400 text-xs font-mono whitespace-nowrap">{t.paciente?.documento || "—"}</td>
                        <td className="px-3 py-3 text-gray-500 text-xs max-w-[120px] truncate">{t.tipo_servicio || "—"}</td>
                        <td className="px-3 py-3 text-gray-600 text-xs whitespace-nowrap">{t.destino || "—"}</td>
                        <td className="px-3 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${ESTADO_COLORES[t.estado] || "bg-gray-100 text-gray-500"}`}>
                            {ESTADO_LABELS[t.estado] || t.estado?.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-gray-500 text-xs">{t.tiempo_espera_min != null ? `${t.tiempo_espera_min}m` : "—"}</td>
                        <td className="px-3 py-3 text-gray-500 text-xs">{t.tiempo_atencion_min != null ? `${t.tiempo_atencion_min}m` : "—"}</td>
                        <td className="px-3 py-3 text-gray-400 text-xs whitespace-nowrap">
                          {new Date(t.creado_en).toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" })}
                          {" "}
                          {new Date(t.creado_en).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── CONFIGURACIÓN ── */}
        {tab === "config" && (
          <div>
            <h2 className="text-xl font-bold text-gray-800 mb-6">Configuración de sede</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Horario */}
              <div className="bg-white rounded-2xl shadow p-6">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="font-bold text-gray-800">🕐 Horario de atención</h3>
                  {!editandoConfig && (
                    <button onClick={() => setEditandoConfig(true)} className="text-sm text-blue-600 hover:text-blue-800 font-semibold">Editar</button>
                  )}
                </div>

                {cargandoConfig ? (
                  <div className="flex justify-center py-6"><div className="animate-spin rounded-full h-6 w-6 border-4 border-blue-600 border-t-transparent" /></div>
                ) : editandoConfig ? (
                  <div>
                    <div className="grid grid-cols-2 gap-4 mb-4">
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">Hora de inicio</label>
                        <input type="time" value={configEdit.horario_inicio} onChange={(e) => setConfigEdit({ ...configEdit, horario_inicio: e.target.value })}
                          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 focus:border-transparent" />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">Hora de fin</label>
                        <input type="time" value={configEdit.horario_fin} onChange={(e) => setConfigEdit({ ...configEdit, horario_fin: e.target.value })}
                          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 focus:border-transparent" />
                      </div>
                    </div>
                    <div className="mb-4">
                      <label className="block text-xs font-semibold text-gray-600 mb-2">Días de atención</label>
                      <div className="flex flex-wrap gap-2">
                        {DIAS_SEMANA.map((d) => {
                          const activo = configEdit.dias_atencion.includes(d.key);
                          return (
                            <button key={d.key} type="button"
                              onClick={() => setConfigEdit((c) => ({ ...c, dias_atencion: activo ? c.dias_atencion.filter((x) => x !== d.key) : [...c.dias_atencion, d.key] }))}
                              className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition ${activo ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-500 border-gray-300 hover:bg-gray-50"}`}>
                              {d.label}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-xs text-gray-400 mt-2">Fuera de estos días y del horario, el formulario del paciente quedará bloqueado.</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={guardarHorario} className="flex-1 bg-blue-600 text-white py-2 rounded-lg font-semibold text-sm hover:bg-blue-700 transition">Guardar</button>
                      <button onClick={() => setEditandoConfig(false)} className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition">Cancelar</button>
                    </div>
                  </div>
                ) : (
                  <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                    <p className="text-sm text-blue-700 font-semibold">Horario activo</p>
                    <p className="text-gray-700 mt-1 font-mono text-xl">
                      {config?.horario_inicio || "00:00"} — {config?.horario_fin || "23:59"}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {DIAS_SEMANA.map((d) => {
                        const activo = Array.isArray(config?.dias_atencion) ? config.dias_atencion.includes(d.key) : true;
                        return (
                          <span key={d.key} className={`px-2 py-0.5 rounded-md text-xs font-semibold ${activo ? "bg-blue-100 text-blue-700" : "bg-gray-100 text-gray-400 line-through"}`}>
                            {d.label}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* QR Paciente */}
              <div className="bg-white rounded-2xl border border-slate-200/70 shadow-sm p-6">
                <h3 className="font-bold text-gray-800 mb-4">🔗 Enlace y QR para pacientes</h3>
                <p className="text-sm text-gray-500 mb-3">Comparta este enlace o coloque el código QR en recepción para que los pacientes pidan su turno:</p>
                <div className="bg-gray-50 border border-gray-100 p-3 rounded-xl font-mono text-sm break-all text-gray-700 mb-3">
                  {frontendUrl}/paciente
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button onClick={() => copiarUrl(`${frontendUrl}/paciente`, "paciente")}
                    className="flex-1 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 text-sm font-semibold transition">
                    {urlCopiada === "paciente" ? "✓ ¡Copiado!" : "📋 Copiar enlace"}
                  </button>
                  <button onClick={() => setMostrarQR((v) => !v)}
                    className="flex-1 py-2.5 border border-blue-200 text-blue-700 bg-blue-50 rounded-xl hover:bg-blue-100 text-sm font-semibold transition">
                    {mostrarQR ? "Ocultar QR" : "📱 Generar QR"}
                  </button>
                </div>
                {mostrarQR && (
                  <div className="mt-5 flex flex-col items-center gap-3 animate-scale-in">
                    <div id="qr-paciente" className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
                      <QRCodeCanvas value={`${frontendUrl}/paciente`} size={216} level="M" marginSize={2} />
                    </div>
                    <p className="text-xs text-gray-400 text-center">Escanee con la cámara del celular para pedir un turno</p>
                    <button onClick={descargarQR}
                      className="py-2 px-5 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 text-sm font-semibold transition">
                      ⬇️ Descargar PNG
                    </button>
                  </div>
                )}
              </div>

              {/* Estado del sistema (solo SUPERADMIN) */}
              {esSuperAdmin && (
                <div className="bg-white rounded-2xl shadow p-6">
                  <h3 className="font-bold text-gray-800 mb-4">📊 Estado del sistema</h3>
                  <div className="space-y-3">
                    {[
                      { label: "Versión", valor: "Fila Digital v1.0" },
                      { label: "Backend", valor: "● Activo", clase: "text-green-600 font-semibold" },
                      { label: "Base de datos", valor: "● Conectada", clase: "text-green-600 font-semibold" },
                      { label: "WebSocket", valor: "● Activo", clase: "text-green-600 font-semibold" },
                    ].map((item) => (
                      <div key={item.label} className="flex justify-between text-sm">
                        <span className="text-gray-500">{item.label}</span>
                        <span className={item.clase || "text-gray-800 font-semibold"}>{item.valor}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Herramientas de desarrollo (solo SUPERADMIN) */}
              {esSuperAdmin && (
                <div className="bg-white rounded-2xl shadow p-6">
                  <h3 className="font-bold text-gray-800 mb-4">🛠️ Herramientas de desarrollo</h3>
                  <div className="space-y-2 text-sm text-gray-600">
                    <p><code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs">npx prisma studio</code> — Explorar la base de datos</p>
                    <p><code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs">npx prisma migrate dev</code> — Aplicar migraciones</p>
                    <p><code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs">npx tsx prisma/seed.ts</code> — Cargar datos de prueba</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── ANALÍTICAS (SUPERADMIN) ── */}
        {tab === "analiticas" && esSuperAdmin && (
          <div>
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Analíticas de desempeño</h2>
                <p className="text-sm text-gray-500 mt-0.5">Últimos 30 días</p>
              </div>
              <button onClick={cargarAnaliticas} className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm font-semibold">🔄 Actualizar</button>
            </div>

            {cargandoAnaliticas ? (
              <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-10 w-10 border-4 border-purple-600 border-t-transparent" /></div>
            ) : !analiticas ? (
              <div className="bg-white rounded-2xl shadow p-12 text-center text-gray-400">
                <p className="text-4xl mb-3">📈</p>
                <p>No hay datos de analíticas disponibles</p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Resumen global */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: "Total turnos (30d)", valor: analiticas.total_turnos ?? 0, color: "text-blue-600", bg: "bg-blue-50" },
                    { label: "Completados", valor: analiticas.completados ?? 0, color: "text-green-600", bg: "bg-green-50" },
                    { label: "T. promedio global", valor: `${analiticas.tiempo_promedio_global ?? 0}m`, color: "text-purple-600", bg: "bg-purple-50" },
                    { label: "Tasa de ausentismo", valor: `${analiticas.tasa_no_show ?? 0}%`, color: "text-red-600", bg: "bg-red-50" },
                  ].map((k) => (
                    <div key={k.label} className={`${k.bg} rounded-2xl p-5 text-center`}>
                      <p className="text-xs text-gray-500 font-medium mb-1">{k.label}</p>
                      <p className={`text-3xl font-bold ${k.color}`}>{k.valor}</p>
                    </div>
                  ))}
                </div>

                {/* Desempeño por consultorio */}
                {analiticas.consultorios?.length > 0 && (
                  <div className="bg-white rounded-2xl shadow overflow-hidden">
                    <div className="px-6 py-4 bg-gray-50 border-b">
                      <h3 className="font-bold text-gray-800">Desempeño por consultorio</h3>
                    </div>
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b">
                        <tr>
                          {["Consultorio", "Total atendidos", "T. promedio", "Más largo", "Completados"].map((h) => (
                            <th key={h} className="px-4 py-3 text-left font-semibold text-gray-600 text-xs uppercase">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {analiticas.consultorios.map((c: any) => (
                          <tr key={c.consultorio_id || c.nombre} className="hover:bg-gray-50">
                            <td className="px-4 py-3 font-semibold text-gray-800">{c.nombre}</td>
                            <td className="px-4 py-3">{c.total_turnos}</td>
                            <td className="px-4 py-3 text-purple-700 font-semibold">{c.tiempo_promedio}m</td>
                            <td className="px-4 py-3 text-red-600">{c.tiempo_maximo}m</td>
                            <td className="px-4 py-3">
                              <span className="bg-green-100 text-green-700 px-2 py-0.5 rounded-full text-xs font-semibold">{c.completados}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Estadísticas diarias */}
                {analiticas.por_dia?.length > 0 && (
                  <div className="bg-white rounded-2xl shadow overflow-hidden">
                    <div className="px-6 py-4 bg-gray-50 border-b">
                      <h3 className="font-bold text-gray-800">Tendencia diaria (últimos 7 días)</h3>
                    </div>
                    <div className="p-6">
                      <div className="space-y-3">
                        {analiticas.por_dia.slice(0, 7).map((d: any) => {
                          const pct = Math.min(100, Math.round((d.completados / Math.max(d.total, 1)) * 100));
                          return (
                            <div key={d.fecha} className="flex items-center gap-3">
                              <span className="text-xs text-gray-500 w-24 shrink-0 font-mono">
                                {new Date(d.fecha).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" })}
                              </span>
                              <div className="flex-1 bg-gray-100 rounded-full h-4 overflow-hidden">
                                <div className="bg-blue-500 h-4 rounded-full transition-all" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-xs text-gray-600 w-24 shrink-0 text-right">{d.completados}/{d.total} ({pct}%)</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
