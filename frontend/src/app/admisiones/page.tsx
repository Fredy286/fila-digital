"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import { apiClient } from "@/lib/api";
import { useWebSocket } from "@/hooks/useWebSocket";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmDialog";

type Vista = "citas" | "cola" | "modulos" | "historial";

const ESTADO_COLORES: Record<string, string> = {
  EN_ESPERA: "bg-yellow-100 text-yellow-800 border-yellow-300",
  LLAMADO: "bg-blue-100 text-blue-800 border-blue-300",
  LLEGO_MODULO: "bg-indigo-100 text-indigo-800 border-indigo-300",
  EN_ADMISIONES: "bg-purple-100 text-purple-800 border-purple-300",
  REGISTRADO: "bg-cyan-100 text-cyan-800 border-cyan-300",
  DERIVADO_CONSULTORIO: "bg-teal-100 text-teal-800 border-teal-300",
  LLAMADO_CONSULTORIO: "bg-blue-100 text-blue-800 border-blue-300",
  EN_CONSULTA: "bg-green-100 text-green-800 border-green-300",
  COMPLETADO: "bg-gray-100 text-gray-500 border-gray-200",
  CANCELADO: "bg-red-100 text-red-700 border-red-300",
  NO_SHOW: "bg-orange-100 text-orange-700 border-orange-300",
  AUSENTE: "bg-orange-100 text-orange-700 border-orange-300",
  DEVUELTO_ADMISIONES: "bg-rose-100 text-rose-700 border-rose-300",
};

const ESTADO_LABELS: Record<string, string> = {
  EN_ESPERA: "En espera",
  LLAMADO: "Llamado",
  LLEGO_MODULO: "Llegó al módulo",
  EN_ADMISIONES: "En admisiones",
  REGISTRADO: "Registrado",
  DERIVADO_CONSULTORIO: "Asignado a consultorio",
  LLAMADO_CONSULTORIO: "Llamado al consultorio",
  EN_CONSULTA: "En consulta",
  COMPLETADO: "Completado",
  CANCELADO: "Cancelado",
  NO_SHOW: "Ausente",
  AUSENTE: "Ausente",
  DEVUELTO_ADMISIONES: "Devuelto de consultorio",
};

export default function AdmisionesPage() {
  const router = useRouter();
  const { usuario } = useAuthStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [sedeId, setSedeId] = useState("");
  const [colaCitas, setColaCitas] = useState<any[]>([]);
  const [colaAdmisiones, setColaAdmisiones] = useState<any[]>([]);
  const [consultorios, setConsultorios] = useState<any[]>([]);
  const [modulos, setModulos] = useState<any[]>([]);
  const [kpi, setKpi] = useState<any>(null);
  const [historial, setHistorial] = useState<any[]>([]);
  const [cargando, setCargando] = useState(true);
  const [vista, setVista] = useState<Vista>("citas");
  const [accionando, setAccionando] = useState<string | null>(null);

  useEffect(() => {
    const sid = localStorage.getItem("sedeId");
    if (sid) setSedeId(sid);
    else if (!usuario) router.push("/login");
  }, [usuario, router]);

  const cargarDatos = useCallback(async () => {
    if (!sedeId) return;
    try {
      const [colaCitasRes, colaAdmRes, consultoriosRes, modulosRes, kpiRes] = await Promise.all([
        apiClient.getColaCitas(sedeId),
        apiClient.getColaAdmisiones(sedeId),
        apiClient.getConsultorios(sedeId),
        apiClient.getModulosAdmisiones(sedeId),
        apiClient.getKpiAdmisiones(sedeId),
      ]);
      setColaCitas(colaCitasRes?.data || []);
      setColaAdmisiones(colaAdmRes?.data?.turnos || colaAdmRes?.data || []);
      setConsultorios(consultoriosRes?.data || []);
      setModulos(Array.isArray(modulosRes?.data) ? modulosRes.data : modulosRes?.data?.modulos || []);
      setKpi(kpiRes?.data || null);
    } catch (e) {
      console.error("Error cargando datos admisiones", e);
    } finally {
      setCargando(false);
    }
  }, [sedeId]);

  const cargarHistorial = useCallback(async () => {
    if (!sedeId) return;
    try {
      const res = await apiClient.historialReciente(sedeId);
      setHistorial(res?.data || []);
    } catch (e) {
      console.error("Error cargando historial", e);
    }
  }, [sedeId]);

  useWebSocket({
    sedeId,
    onColaActualizada: cargarDatos,
    onTurnoNuevo: cargarDatos,
    onTurnoEstadoCambio: cargarDatos,
  });

  useEffect(() => {
    if (!sedeId) return;
    cargarDatos();
    const intervalo = setInterval(cargarDatos, 30000);
    return () => clearInterval(intervalo);
  }, [sedeId, cargarDatos]);

  useEffect(() => {
    if (vista === "historial" && sedeId) cargarHistorial();
  }, [vista, sedeId, cargarHistorial]);

  async function ejecutarAccion(
    turnoId: string,
    nuevoEstado: string,
    extra?: Record<string, unknown>,
    mensajeExito?: string
  ) {
    setAccionando(turnoId + nuevoEstado);
    try {
      await apiClient.cambiarEstadoTurno(turnoId, { nuevo_estado: nuevoEstado, ...extra });
      await cargarDatos();
      if (mensajeExito) toast.success(mensajeExito);
    } catch (e: any) {
      toast.error(e?.message || "Error al procesar la acción");
    } finally {
      setAccionando(null);
    }
  }

  async function reLlamarTurno(turnoId: string, codigo: string) {
    try {
      await apiClient.reLlamarTurno(turnoId);
      toast.success(`Turno ${codigo} llamado nuevamente`);
    } catch (e: any) {
      toast.error(e?.message || "Error al volver a llamar");
    }
  }

  async function marcarNoSePresentó(turnoId: string, codigo: string) {
    const ok = await confirm({
      title: "No se presentó",
      message: `¿Confirma que el paciente del turno ${codigo} no se presentó?`,
      confirmLabel: "Confirmar ausencia",
      cancelLabel: "Cancelar",
      variant: "warning",
    });
    if (!ok) return;
    await ejecutarAccion(turnoId, "NO_SHOW", {}, `Turno ${codigo} marcado como ausente`);
  }

  // Cita que no aparece registrada en el sistema de la clínica → pasa a la
  // cola de admisiones con el mismo turno para resolverla en ventanilla
  async function enviarAAdmisiones(turnoId: string, codigo: string) {
    const ok = await confirm({
      title: "Enviar a admisiones",
      message: `¿La cita del turno ${codigo} no aparece registrada? El paciente pasará a la cola de admisiones con el mismo turno para ser llamado en ventanilla.`,
      confirmLabel: "Enviar a admisiones",
      cancelLabel: "Cancelar",
      variant: "info",
    });
    if (!ok) return;
    setAccionando(turnoId + "ENVIAR_ADMISIONES");
    try {
      await apiClient.enviarAdmisiones(turnoId);
      await cargarDatos();
      toast.success(`Turno ${codigo} enviado a la cola de admisiones`);
    } catch (e: any) {
      toast.error(e?.message || "Error al enviar a admisiones");
    } finally {
      setAccionando(null);
    }
  }

  // Cancelar un turno que aún está en espera (p. ej. registro duplicado o error)
  async function cancelarTurnoEnEspera(turnoId: string, codigo: string) {
    const ok = await confirm({
      title: "Cancelar turno",
      message: `¿Desea cancelar el turno ${codigo}? El paciente saldrá de la cola.`,
      confirmLabel: "Cancelar turno",
      cancelLabel: "Volver",
      variant: "danger",
    });
    if (!ok) return;
    setAccionando(turnoId + "CANCELAR");
    try {
      await apiClient.cancelarTurno(turnoId);
      await cargarDatos();
      toast.success(`Turno ${codigo} cancelado`);
    } catch (e: any) {
      toast.error(e?.message || "Error al cancelar el turno");
    } finally {
      setAccionando(null);
    }
  }

  async function toggleModulo(modulo: any) {
    const nuevoEstado = modulo.estado === "ACTIVO" ? "PAUSADO" : "ACTIVO";
    const ok = await confirm({
      title: `${nuevoEstado === "PAUSADO" ? "Pausar" : "Activar"} módulo`,
      message: `¿Desea ${nuevoEstado === "PAUSADO" ? "pausar" : "activar"} el módulo "${modulo.nombre}"?`,
      confirmLabel: nuevoEstado === "PAUSADO" ? "Pausar" : "Activar",
      variant: nuevoEstado === "PAUSADO" ? "warning" : "info",
    });
    if (!ok) return;
    try {
      await apiClient.pausarModulo(sedeId, modulo.id, nuevoEstado);
      await cargarDatos();
      toast.success(`Módulo ${nuevoEstado === "PAUSADO" ? "pausado" : "activado"}`);
    } catch (e: any) {
      toast.error(e?.message || "Error al cambiar estado del módulo");
    }
  }

  if (cargando) {
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-14 w-14 border-4 border-blue-600 border-t-transparent mx-auto mb-4" />
          <p className="text-gray-700 font-semibold text-lg">Cargando panel de admisiones...</p>
        </div>
      </div>
    );
  }

  // Capacidad a nivel sede: bloquear "Llamar" cuando todos los módulos activos están ocupados
  const modulosActivos = modulos.filter((m: any) => m.estado === "ACTIVO").length;
  const turnosActivosAdmisiones = colaAdmisiones.filter((t: any) =>
    ["LLAMADO", "EN_ADMISIONES"].includes(t.estado)
  ).length;
  const miModuloBloqueado = modulosActivos > 0 && turnosActivosAdmisiones >= modulosActivos;

  // Stats derivadas
  const citasPendientes = colaCitas.filter((t) => t.estado === "EN_ESPERA").length;
  const citasAsignadas = colaCitas.filter((t) => t.estado === "DERIVADO_CONSULTORIO").length;
  const colaActiva = colaAdmisiones.filter((t) =>
    !["COMPLETADO", "CANCELADO", "NO_SHOW", "DERIVADO_CONSULTORIO"].includes(t.estado)
  );
  const consultoriosActivos = consultorios.filter((c) => c.estado === "ACTIVO" || c.estado === "OCUPADO");

  return (
    <div className="min-h-screen bg-transparent">
      {/* ── Header ── */}
      <div className="bg-white shadow-sm px-6 py-4">
        <div className="w-full flex justify-between items-center">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-icon.svg" alt="Clínica Piedecuesta" className="h-10 w-auto" />
            <div>
              <h1 className="text-xl font-bold text-gray-900">Panel de Admisiones</h1>
              <p className="text-xs text-gray-500">
                {new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {usuario?.nombre && (
              <span className="text-sm text-gray-600 font-medium hidden md:block">{usuario.nombre}</span>
            )}
            <button
              onClick={async () => {
                const ok = await confirm({ title: "Cerrar sesión", message: "¿Desea cerrar la sesión?", confirmLabel: "Cerrar sesión", variant: "danger" });
                if (ok) { localStorage.clear(); router.push("/login"); }
              }}
              className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-semibold transition"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>

      {/* ── KPIs ── */}
      <div className="bg-white border-b shadow-sm px-6 py-3">
        <div className="w-full grid grid-cols-2 md:grid-cols-6 gap-3">
          {[
            { label: "Total hoy", valor: kpi?.totalTurnos ?? 0, color: "text-blue-600", dot: "bg-blue-500" },
            { label: "Completados", valor: kpi?.completados ?? 0, color: "text-green-600", dot: "bg-green-500" },
            { label: "En cola", valor: colaActiva.length, color: "text-yellow-600", dot: "bg-yellow-500" },
            { label: "Citas pendientes", valor: citasPendientes, color: "text-indigo-600", dot: "bg-indigo-500" },
            { label: "Ausentes", valor: kpi?.noShows ?? 0, color: "text-red-600", dot: "bg-red-500" },
            { label: "T. promedio", valor: `${kpi?.tiempoPromedioMinutos ?? 0}m`, color: "text-purple-600", dot: "bg-purple-500" },
          ].map((k) => (
            <div key={k.label} className="text-center">
              <div className="flex items-center justify-center gap-1.5 mb-1">
                <span className={`w-2 h-2 rounded-full ${k.dot}`} />
                <p className="text-xs text-gray-500 font-medium">{k.label}</p>
              </div>
              <p className={`text-2xl font-bold ${k.color}`}>{k.valor}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="bg-white border-b px-6">
        <div className="w-full flex overflow-x-auto">
          {[
            { id: "citas", label: `Citas programadas`, icon: "📅", badge: citasPendientes > 0 ? citasPendientes : null, badgeColor: "bg-indigo-500" },
            { id: "cola", label: `Cola admisiones`, icon: "🗣️", badge: colaActiva.length > 0 ? colaActiva.length : null, badgeColor: "bg-yellow-500" },
            { id: "modulos", label: "Módulos", icon: "🖥️", badge: null, badgeColor: "" },
            { id: "historial", label: "Historial", icon: "📋", badge: null, badgeColor: "" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setVista(t.id as Vista)}
              className={`flex items-center gap-2 px-5 py-3 font-semibold text-sm border-b-2 transition whitespace-nowrap shrink-0 ${
                vista === t.id ? "border-blue-600 text-blue-600" : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              {t.icon} {t.label}
              {t.badge !== null && (
                <span className={`${t.badgeColor} text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center`}>
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Consultorios activos (barra lateral info) ── */}
      <div className="w-full px-6 pt-4">
        {consultoriosActivos.length > 0 && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 mb-4 flex flex-wrap gap-2 items-center">
            <span className="text-blue-700 font-semibold text-sm shrink-0">Consultorios activos:</span>
            {consultoriosActivos.map((c) => (
              <span key={c.id} className="bg-white border border-blue-200 text-blue-800 text-sm px-3 py-1 rounded-full font-medium shadow-sm">
                {c.nombre}
                {c.profesional && <span className="text-blue-500"> — {c.profesional.split(" ")[0]}</span>}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="w-full px-6 pb-6">

        {/* ── CITAS PROGRAMADAS ── */}
        {vista === "citas" && (
          <div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Col 1: Pendientes de confirmar */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <span className="w-3 h-3 rounded-full bg-yellow-500" />
                  <h2 className="font-bold text-gray-800">Pendientes de confirmar ({citasPendientes})</h2>
                </div>
                <div className="space-y-3">
                  {colaCitas.filter((t) => t.estado === "EN_ESPERA").length === 0 ? (
                    <div className="bg-white rounded-xl p-8 text-center text-gray-400 border border-dashed border-gray-200">
                      <p className="text-3xl mb-2">📭</p>
                      <p>Sin citas pendientes de confirmar</p>
                    </div>
                  ) : (
                    colaCitas.filter((t) => t.estado === "EN_ESPERA").map((turno) => (
                      <CitaCard
                        key={turno.id}
                        turno={turno}
                        consultorios={consultorios}
                        accionando={accionando}
                        onConfirmar={async (turnoId: string, consultorioId: string) => {
                          setAccionando(turnoId + "CONFIRMAR");
                          try {
                            await apiClient.confirmarCita(turnoId, consultorioId);
                            await cargarDatos();
                            toast.success("Cita confirmada y paciente asignado al consultorio");
                          } catch (e: any) {
                            toast.error(e?.message || "Error al confirmar cita");
                          } finally {
                            setAccionando(null);
                          }
                        }}
                        onEnviarAdmisiones={enviarAAdmisiones}
                      />
                    ))
                  )}
                </div>
              </div>

              {/* Col 2: Ya confirmados / asignados */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <span className="w-3 h-3 rounded-full bg-teal-500" />
                  <h2 className="font-bold text-gray-800">Asignados a consultorio ({citasAsignadas})</h2>
                </div>
                <div className="space-y-3">
                  {colaCitas.filter((t) => t.estado === "DERIVADO_CONSULTORIO").length === 0 ? (
                    <div className="bg-white rounded-xl p-8 text-center text-gray-400 border border-dashed border-gray-200">
                      <p className="text-3xl mb-2">✅</p>
                      <p>Sin pacientes asignados aún</p>
                    </div>
                  ) : (
                    colaCitas.filter((t) => t.estado === "DERIVADO_CONSULTORIO").map((turno) => (
                      <div key={turno.id} className="bg-white rounded-xl shadow-sm border border-teal-200 border-l-4 border-l-teal-500 p-4">
                        <div className="flex justify-between items-start">
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-mono text-lg font-bold text-teal-700">{turno.codigo_turno}</span>
                              {turno.es_prioritario && <span className="bg-yellow-100 text-yellow-800 text-xs font-bold px-2 py-0.5 rounded-full border border-yellow-300">⭐ Prioritario</span>}
                            </div>
                            <p className="font-semibold text-gray-900">{turno.paciente?.nombre_completo}</p>
                            <p className="text-xs text-gray-500">{turno.paciente?.tipo_documento} {turno.paciente?.numero_documento}</p>
                            {turno.consultorio && (
                              <p className="text-sm text-teal-700 font-medium mt-1">→ {turno.consultorio.nombre}</p>
                            )}
                          </div>
                          <div className="text-right">
                            <span className="bg-teal-100 text-teal-700 text-xs font-semibold px-2 py-1 rounded-full">Asignado</span>
                            <p className="text-xs text-gray-400 mt-2">{turno.tiempo_espera_minutos}m espera</p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── COLA ADMISIONES ── */}
        {vista === "cola" && (
          <div className="space-y-3">
            {colaActiva.length === 0 ? (
              <div className="bg-white rounded-2xl shadow p-16 text-center">
                <p className="text-5xl mb-4">📭</p>
                <p className="text-xl font-semibold text-gray-400">No hay pacientes en cola de admisiones</p>
                <p className="text-sm text-gray-400 mt-2">Los turnos aparecerán aquí a medida que lleguen</p>
              </div>
            ) : (
              colaActiva.map((turno) => (
                <TurnoAdmisionCard
                  key={turno.id}
                  turno={turno}
                  consultorios={consultorios}
                  accionando={accionando}
                  moduloBloqueado={miModuloBloqueado}
                  onAccion={ejecutarAccion}
                  onNoSePresentó={marcarNoSePresentó}
                  onCancelar={cancelarTurnoEnEspera}
                  onReLlamar={reLlamarTurno}
                  onDerivar={async (turnoId: string, consultorioId: string) => {
                    setAccionando(turnoId + "DERIVAR");
                    try {
                      await apiClient.derivarTurno(turnoId, { consultorio_id: consultorioId });
                      await cargarDatos();
                      toast.success("Paciente derivado al consultorio");
                    } catch (e: any) {
                      toast.error(e?.message || "Error al derivar turno");
                    } finally {
                      setAccionando(null);
                    }
                  }}
                />
              ))
            )}
          </div>
        )}

        {/* ── MÓDULOS ── */}
        {vista === "modulos" && (
          <div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {modulos.length === 0 ? (
                <div className="md:col-span-3 bg-white rounded-2xl shadow p-12 text-center text-gray-400">
                  <p className="text-4xl mb-3">🖥️</p>
                  <p>No hay módulos configurados para esta sede</p>
                </div>
              ) : (
                modulos.map((modulo) => (
                  <ModuloCard key={modulo.id} modulo={modulo} onToggle={() => toggleModulo(modulo)} />
                ))
              )}
            </div>

            {(kpi?.pacientesEnEsperaLarga ?? 0) > 0 && (
              <div className="mt-6 bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3">
                <span className="text-2xl">⚠️</span>
                <div>
                  <p className="font-bold text-red-800">{kpi.pacientesEnEsperaLarga} paciente(s) llevan más de 20 minutos esperando</p>
                  <p className="text-sm text-red-600">Revise la cola y atiéndalos con prioridad</p>
                </div>
                <button onClick={() => setVista("cola")} className="ml-auto bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-red-700">
                  Ver cola →
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── HISTORIAL ── */}
        {vista === "historial" && (
          <div className="bg-white rounded-2xl shadow overflow-hidden">
            <div className="px-6 py-4 bg-gray-50 border-b flex justify-between items-center">
              <h2 className="font-bold text-gray-800">Actividad reciente (última hora)</h2>
              <button onClick={cargarHistorial} className="text-blue-600 text-sm font-semibold hover:text-blue-700">
                🔄 Actualizar
              </button>
            </div>
            {historial.length === 0 ? (
              <div className="p-12 text-center text-gray-400">
                <p className="text-3xl mb-2">📋</p>
                <p>No hay eventos en la última hora</p>
              </div>
            ) : (
              <div className="divide-y">
                {historial.map((ev: any, idx: number) => (
                  <div key={idx} className="px-6 py-3 flex items-center gap-4 hover:bg-gray-50 transition">
                    <span className="text-xs text-gray-400 w-14 shrink-0 font-mono">
                      {new Date(ev.timestamp).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <span className="font-mono font-bold text-blue-700 w-20 shrink-0 text-sm">{ev.turno_codigo}</span>
                    <span className="text-sm text-gray-700 flex-1 truncate">{ev.paciente}</span>
                    <span className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-full shrink-0">
                      {({
                        TURNO_CREADO: "Turno creado",
                        TURNO_LLAMADO: "Llamado",
                        TURNO_LLEGADA: "Llegó",
                        TURNO_EN_ATENCION: "En atención",
                        TURNO_REGISTRADO: "Registrado",
                        TURNO_DERIVADO: "Derivado a consultorio",
                        TURNO_DEVUELTO: "Devuelto de consultorio",
                        TURNO_COMPLETADO: "Completado",
                        TURNO_CANCELADO: "Cancelado",
                        TURNO_NO_SHOW: "No se presentó",
                        TURNO_REASIGNADO: "Reasignado",
                      } as Record<string, string>)[ev.accion] || ev.accion?.replace(/_/g, " ")}
                    </span>
                    <span className="text-xs text-gray-400 shrink-0 hidden md:block">{ev.usuario}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── CitaCard: Pacientes con cita programada ──────────────────────────────────
function CitaCard({
  turno,
  consultorios,
  accionando,
  onConfirmar,
  onEnviarAdmisiones,
}: {
  turno: any;
  consultorios: any[];
  accionando: string | null;
  onConfirmar: (turnoId: string, consultorioId: string) => Promise<void>;
  onEnviarAdmisiones: (turnoId: string, codigo: string) => Promise<void>;
}) {
  const [expandido, setExpandido] = useState(false);
  const [consultorioSel, setConsultorioSel] = useState("");
  const ocupado = accionando?.startsWith(turno.id) ?? false;
  const minutosEspera = Math.floor((Date.now() - new Date(turno.creado_en).getTime()) / 60000);
  const esTarde = minutosEspera > 30;

  const consultoriosDisponibles = consultorios.filter(
    (c) => (c.estado === "ACTIVO" || c.estado === "OCUPADO" || !c.estado) && c.usuario_id
  );

  const fechaNac = turno.paciente?.fecha_nacimiento
    ? new Date(turno.paciente.fecha_nacimiento).toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" })
    : null;

  return (
    <div className={`bg-white rounded-xl shadow-sm border-l-4 p-4 ${turno.es_prioritario ? "border-yellow-500" : esTarde ? "border-red-400" : "border-indigo-400"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="font-mono text-xl font-bold text-indigo-700">{turno.codigo_turno}</span>
            {turno.es_prioritario && (
              <span className="bg-yellow-100 text-yellow-800 text-xs font-bold px-2 py-0.5 rounded-full border border-yellow-300">
                ⭐ {turno.tipo_prioridad?.replace(/_/g, " ") || "Prioritario"}
              </span>
            )}
          </div>
          <p className="font-semibold text-gray-900">{turno.paciente?.nombre_completo}</p>
          <p className="text-xs text-gray-500">
            {turno.paciente?.tipo_documento} {turno.paciente?.numero_documento}
          </p>
          {fechaNac && <p className="text-xs text-gray-400">Fecha nac: {fechaNac}</p>}
          <p className="text-sm text-gray-600 mt-1">{turno.tipo_servicio}</p>
          {turno.numero_cita && (
            <p className="text-xs text-gray-400 mt-0.5">
              N° cita: <span className="font-mono font-medium">{turno.numero_cita}</span>
            </p>
          )}
          {turno.observaciones && (
            <p className="text-xs text-gray-500 mt-1 bg-gray-50 rounded px-2 py-1">{turno.observaciones}</p>
          )}
        </div>
        <div className="text-right shrink-0">
          <p className={`text-xl font-bold tabular-nums ${esTarde ? "text-red-600" : "text-gray-400"}`}>
            {minutosEspera}m
          </p>
          <p className="text-xs text-gray-400">espera</p>
          {esTarde && <p className="text-xs font-bold text-red-500 mt-1">⚠️ Demorado</p>}
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap gap-2">
        <button
          onClick={() => setExpandido((v) => !v)}
          disabled={ocupado}
          className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold py-2 rounded-lg transition disabled:opacity-40"
        >
          {expandido ? "Ocultar" : "📋 Confirmar y asignar consultorio"}
        </button>
        <button
          onClick={() => onEnviarAdmisiones(turno.id, turno.codigo_turno)}
          disabled={ocupado}
          title="La cita no aparece registrada: el paciente pasa a la cola de admisiones con el mismo turno"
          className="border border-blue-300 text-blue-600 hover:bg-blue-50 text-sm font-semibold px-3 py-2 rounded-lg transition disabled:opacity-40"
        >
          🗣️ Enviar a admisiones
        </button>
      </div>

      {expandido && (
        <div className="mt-3 bg-indigo-50 rounded-xl p-4 border border-indigo-200">
          <p className="text-sm font-semibold text-gray-700 mb-1">Registro completado en su software</p>
          <p className="text-xs text-gray-500 mb-3">Seleccione el consultorio al que debe asistir el paciente:</p>
          {consultoriosDisponibles.length === 0 ? (
            <p className="text-sm text-red-600">No hay consultorios con médico asignado. Asigne un médico en el panel de administración.</p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-2 mb-3 max-h-40 overflow-y-auto pr-1">
                {consultoriosDisponibles.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setConsultorioSel(c.id)}
                    className={`text-left px-3 py-2 rounded-lg border text-sm transition ${
                      consultorioSel === c.id
                        ? "border-indigo-500 bg-white text-indigo-800 font-semibold shadow-sm"
                        : "border-gray-200 bg-white text-gray-700 hover:border-indigo-300"
                    }`}
                  >
                    <span className="font-semibold">{c.nombre}</span>
                    {c.especialidad && <span className="text-gray-500"> · {c.especialidad}</span>}
                    {c.profesional && <span className="text-indigo-600 block text-xs">{c.profesional}</span>}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => onConfirmar(turno.id, consultorioSel)}
                  disabled={!consultorioSel || ocupado}
                  className="flex-1 bg-indigo-600 text-white py-2 rounded-lg font-semibold text-sm hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  {ocupado ? "Confirmando..." : "Confirmar asignación →"}
                </button>
                <button
                  onClick={() => { setExpandido(false); setConsultorioSel(""); }}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition"
                >
                  Cancelar
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── TurnoAdmisionCard: Cola de admisiones ────────────────────────────────────
function TurnoAdmisionCard({
  turno,
  consultorios,
  accionando,
  moduloBloqueado,
  onAccion,
  onNoSePresentó,
  onCancelar,
  onDerivar,
  onReLlamar,
}: {
  turno: any;
  consultorios: any[];
  accionando: string | null;
  moduloBloqueado: boolean;
  onAccion: (id: string, estado: string, extra?: Record<string, unknown>, msg?: string) => Promise<void>;
  onNoSePresentó: (turnoId: string, codigo: string) => Promise<void>;
  onCancelar: (turnoId: string, codigo: string) => Promise<void>;
  onDerivar: (id: string, consultorioId: string) => Promise<void>;
  onReLlamar: (turnoId: string, codigo: string) => Promise<void>;
}) {
  const [mostrarDerivar, setMostrarDerivar] = useState(false);
  const [consultorioSel, setConsultorioSel] = useState("");
  const ocupado = accionando !== null && accionando.startsWith(turno.id);
  const minutosEspera = Math.floor((Date.now() - new Date(turno.creado_en).getTime()) / 60000);
  const esTarde = minutosEspera > 20 && turno.estado === "EN_ESPERA";
  const nombrePaciente = turno.paciente?.nombre_completo || turno.paciente_nombre || "—";

  // Solo consultorios con médico asignado
  const consultoriosDisponibles = consultorios.filter(
    (c) => (c.estado === "ACTIVO" || c.estado === "OCUPADO" || !c.estado) && c.usuario_id
  );

  return (
    <div className={`bg-white rounded-xl shadow border-l-4 p-5 transition ${
      turno.es_prioritario ? "border-yellow-500" : esTarde ? "border-red-400" : turno.estado === "DEVUELTO_ADMISIONES" ? "border-rose-400" : "border-gray-200"
    }`}>
      <div className="flex items-start gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-2xl font-bold font-mono text-blue-700">{turno.codigo_turno}</span>
            {turno.es_prioritario && (
              <span className="bg-yellow-100 text-yellow-800 text-xs font-bold px-2 py-0.5 rounded-full border border-yellow-300">
                ⭐ {turno.tipo_prioridad?.replace(/_/g, " ") || "Prioritario"}
              </span>
            )}
            {turno.estado === "DEVUELTO_ADMISIONES" && (
              <span className="bg-rose-100 text-rose-700 text-xs font-bold px-2 py-0.5 rounded-full border border-rose-300">
                Devuelto de consultorio
              </span>
            )}
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${ESTADO_COLORES[turno.estado] || "bg-gray-100 text-gray-500"}`}>
              {ESTADO_LABELS[turno.estado] || turno.estado}
            </span>
          </div>
          <p className="font-semibold text-gray-900 truncate">{nombrePaciente}</p>
          <p className="text-xs text-gray-500">
            {turno.paciente?.tipo_documento} {turno.paciente?.numero_documento}
          </p>
          {turno.paciente?.fecha_nacimiento && (
            <p className="text-xs text-gray-400">
              Fecha nac:{" "}
              {new Date(turno.paciente.fecha_nacimiento).toLocaleDateString("es-CO", {
                day: "2-digit", month: "2-digit", year: "numeric",
              })}
            </p>
          )}
          <p className="text-sm text-gray-500">{turno.tipo_servicio}</p>
          {turno.observaciones && (
            <p className="text-xs text-blue-600 bg-blue-50 rounded px-2 py-0.5 mt-1">
              {turno.observaciones}
            </p>
          )}
        </div>
        <div className="text-right shrink-0">
          <p className={`text-xl font-bold tabular-nums ${esTarde ? "text-red-600" : "text-gray-400"}`}>
            {minutosEspera}m
          </p>
          <p className="text-xs text-gray-400">espera</p>
          {esTarde && <p className="text-xs font-bold text-red-500 mt-1">⚠️ Demorado</p>}
        </div>
      </div>

      {/* ── Acciones por estado ── */}
      <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-gray-100">
        {turno.estado === "EN_ESPERA" && (
          <>
            <BtnAccion
              variante="primario"
              deshabilitado={ocupado || moduloBloqueado}
              titulo={moduloBloqueado ? "Todos los módulos están ocupados. Finalice una atención antes de llamar a otro paciente." : undefined}
              onClick={() => onAccion(turno.id, "LLAMADO", {}, `Turno ${turno.codigo_turno} llamado`)}
            >
              📢 Llamar
            </BtnAccion>
            <BtnAccion variante="peligro" deshabilitado={ocupado} onClick={() => onCancelar(turno.id, turno.codigo_turno)}>
              Cancelar turno
            </BtnAccion>
          </>
        )}

        {turno.estado === "LLAMADO" && (
          <>
            <BtnAccion variante="exito" deshabilitado={ocupado}
              onClick={() => onAccion(turno.id, "EN_ADMISIONES", {}, "Paciente llegó — atención iniciada")}>
              ✅ Llegó
            </BtnAccion>
            <BtnAccion variante="secundario" deshabilitado={ocupado}
              onClick={() => onReLlamar(turno.id, turno.codigo_turno)}>
              🔊 Volver a llamar
            </BtnAccion>
            <BtnAccion variante="peligro" deshabilitado={ocupado} onClick={() => onNoSePresentó(turno.id, turno.codigo_turno)}>
              No llegó
            </BtnAccion>
          </>
        )}

        {turno.estado === "LLEGO_MODULO" && (
          <BtnAccion variante="morado" deshabilitado={ocupado}
            onClick={() => onAccion(turno.id, "EN_ADMISIONES", {}, "Atención iniciada")}>
            Iniciar atención
          </BtnAccion>
        )}

        {(turno.estado === "EN_ADMISIONES" || turno.estado === "DEVUELTO_ADMISIONES") && (
          <>
            <BtnAccion variante="cyan" deshabilitado={ocupado}
              onClick={() => onAccion(turno.id, "REGISTRADO", {}, "Atención finalizada")}>
              ✓ Finalizar atención
            </BtnAccion>
            <BtnAccion variante="teal" deshabilitado={ocupado}
              onClick={() => setMostrarDerivar((v) => !v)}>
              🏥 Derivar a consultorio
            </BtnAccion>
            <BtnAccion variante="secundario" deshabilitado={ocupado}
              onClick={() => onAccion(turno.id, "EN_ESPERA", {}, "Turno devuelto a cola")}>
              Devolver a cola
            </BtnAccion>
          </>
        )}

        {turno.estado === "REGISTRADO" && (
          <BtnAccion variante="teal" deshabilitado={ocupado}
            onClick={() => setMostrarDerivar((v) => !v)}>
            🏥 Derivar a consultorio
          </BtnAccion>
        )}

        {ocupado && (
          <span className="text-xs text-gray-400 self-center ml-1 flex items-center gap-1">
            <span className="inline-block w-3 h-3 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
            Procesando...
          </span>
        )}
      </div>

      {/* ── Panel inline: derivar ── */}
      {mostrarDerivar && (
        <div className="mt-3 bg-teal-50 rounded-xl p-4 border border-teal-200">
          <p className="text-sm font-semibold text-gray-700 mb-3">Seleccionar consultorio de destino:</p>
          {consultoriosDisponibles.length === 0 ? (
            <p className="text-sm text-red-600">No hay consultorios con médico asignado. Asigne un médico en el panel de administración.</p>
          ) : (
            <>
              <select
                value={consultorioSel}
                onChange={(e) => setConsultorioSel(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm mb-3 focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              >
                <option value="">-- Seleccionar consultorio --</option>
                {consultoriosDisponibles.map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                    {c.especialidad ? ` — ${c.especialidad}` : ""}
                    {c.profesional ? ` (${c.profesional})` : ""}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    if (!consultorioSel) return;
                    await onDerivar(turno.id, consultorioSel);
                    setMostrarDerivar(false);
                    setConsultorioSel("");
                  }}
                  disabled={!consultorioSel || ocupado}
                  className="flex-1 bg-teal-600 text-white py-2 rounded-lg font-semibold text-sm hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  Confirmar derivación
                </button>
                <button
                  onClick={() => { setMostrarDerivar(false); setConsultorioSel(""); }}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition"
                >
                  Cancelar
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── ModuloCard ───────────────────────────────────────────────────────────────
function ModuloCard({ modulo, onToggle }: { modulo: any; onToggle: () => void }) {
  const activo = modulo.estado === "ACTIVO";
  return (
    <div className={`bg-white rounded-2xl shadow-md p-6 border-2 transition ${activo ? "border-green-300" : "border-gray-200"}`}>
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900">{modulo.nombre}</h3>
          {modulo.usuario && <p className="text-xs text-gray-400 mt-0.5">{modulo.usuario.nombre}</p>}
        </div>
        <span className={`px-3 py-1 rounded-full text-xs font-bold ${activo ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
          {activo ? "● Activo" : "⏸ Pausado"}
        </span>
      </div>

      {modulo.turno_actual ? (
        <div className="bg-blue-50 rounded-xl p-4 mb-4 border border-blue-100">
          <p className="text-xs text-gray-500 mb-1 font-medium uppercase tracking-wide">Atendiendo ahora</p>
          <p className="text-3xl font-bold text-blue-700 font-mono">{modulo.turno_actual.codigo_turno}</p>
          <p className="text-sm text-gray-600 mt-1">{modulo.turno_actual.paciente_nombre}</p>
          <p className="text-xs text-gray-400 mt-1">{modulo.turno_actual.duracion_minutos}m en atención</p>
        </div>
      ) : (
        <div className="bg-gray-50 rounded-xl p-4 mb-4 text-center text-gray-400 text-sm">Sin paciente en este momento</div>
      )}

      <button
        onClick={onToggle}
        className={`w-full py-2.5 rounded-xl font-semibold text-sm transition border ${
          activo ? "border-orange-300 text-orange-600 hover:bg-orange-50" : "border-green-300 text-green-600 hover:bg-green-50"
        }`}
      >
        {activo ? "⏸ Pausar módulo" : "▶ Activar módulo"}
      </button>
    </div>
  );
}

// ─── BtnAccion ────────────────────────────────────────────────────────────────
function BtnAccion({ variante, onClick, deshabilitado, titulo, children }: {
  variante: string; onClick: () => void; deshabilitado: boolean; titulo?: string; children: React.ReactNode;
}) {
  const estilos: Record<string, string> = {
    primario: "bg-blue-600 hover:bg-blue-700 text-white",
    exito: "bg-green-600 hover:bg-green-700 text-white",
    morado: "bg-purple-600 hover:bg-purple-700 text-white",
    cyan: "bg-cyan-600 hover:bg-cyan-700 text-white",
    teal: "bg-teal-600 hover:bg-teal-700 text-white",
    secundario: "border border-gray-300 text-gray-600 hover:bg-gray-50",
    peligro: "border border-orange-300 text-orange-600 hover:bg-orange-50",
  };
  return (
    <button
      onClick={onClick}
      disabled={deshabilitado}
      title={titulo}
      className={`px-4 py-1.5 rounded-lg font-semibold text-sm transition disabled:opacity-40 disabled:cursor-not-allowed ${estilos[variante] || estilos.secundario}`}
    >
      {children}
    </button>
  );
}
