"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import { apiClient } from "@/lib/api";
import { useWebSocket } from "@/hooks/useWebSocket";

type Vista = "cola" | "modulos" | "historial";

const ESTADO_COLORES: Record<string, string> = {
  EN_ESPERA: "bg-yellow-100 text-yellow-800 border-yellow-300",
  LLAMADO: "bg-blue-100 text-blue-800 border-blue-300",
  LLEGO_ADMISIONES: "bg-indigo-100 text-indigo-800 border-indigo-300",
  EN_ADMISIONES: "bg-purple-100 text-purple-800 border-purple-300",
  REGISTRADO: "bg-cyan-100 text-cyan-800 border-cyan-300",
  DERIVADO_CONSULTORIO: "bg-teal-100 text-teal-800 border-teal-300",
  EN_CONSULTA: "bg-green-100 text-green-800 border-green-300",
  COMPLETADO: "bg-gray-100 text-gray-500 border-gray-200",
  ANULADO: "bg-red-100 text-red-700 border-red-300",
  NO_SHOW: "bg-orange-100 text-orange-700 border-orange-300",
};

const ESTADO_LABELS: Record<string, string> = {
  EN_ESPERA: "En espera",
  LLAMADO: "Llamado",
  LLEGO_ADMISIONES: "Llegó",
  EN_ADMISIONES: "En admisiones",
  REGISTRADO: "Registrado",
  DERIVADO_CONSULTORIO: "En consultorio",
  EN_CONSULTA: "En consulta",
  COMPLETADO: "Completado",
  ANULADO: "Anulado",
  NO_SHOW: "No show",
};

export default function AdmisionesPage() {
  const router = useRouter();
  const { usuario } = useAuthStore();
  const [sedeId, setSedeId] = useState("");
  const [cola, setCola] = useState<any>(null);
  const [modulos, setModulos] = useState<any[]>([]);
  const [kpi, setKpi] = useState<any>(null);
  const [historial, setHistorial] = useState<any[]>([]);
  const [cargando, setCargando] = useState(true);
  const [vista, setVista] = useState<Vista>("cola");
  const [accionando, setAccionando] = useState<string | null>(null);

  useEffect(() => {
    const sid = localStorage.getItem("sedeId");
    if (sid) setSedeId(sid);
    else if (!usuario) router.push("/login");
  }, [usuario, router]);

  const cargarDatos = useCallback(async () => {
    if (!sedeId) return;
    try {
      const [colaRes, modulosRes, kpiRes] = await Promise.all([
        apiClient.getColaAdmisiones(sedeId),
        apiClient.getModulosAdmisiones(sedeId),
        apiClient.getKpiAdmisiones(sedeId),
      ]);
      setCola(colaRes?.data || colaRes);
      setModulos(Array.isArray(modulosRes?.data) ? modulosRes.data : modulosRes?.data?.modulos || []);
      setKpi(kpiRes?.data || kpiRes);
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
    extra?: Record<string, unknown>
  ) {
    setAccionando(turnoId + nuevoEstado);
    try {
      await apiClient.cambiarEstadoTurno(turnoId, {
        nuevo_estado: nuevoEstado,
        ...extra,
      });
      await cargarDatos();
    } catch (e: any) {
      alert(
        e?.response?.data?.error?.message || "Error al procesar la acción"
      );
    } finally {
      setAccionando(null);
    }
  }

  async function ejecutarDerivar(turnoId: string, consultorioId: string) {
    setAccionando(turnoId + "DERIVAR");
    try {
      await apiClient.derivarTurno(turnoId, { consultorio_id: consultorioId });
      await cargarDatos();
    } catch (e: any) {
      alert(e?.response?.data?.error?.message || "Error al derivar turno");
    } finally {
      setAccionando(null);
    }
  }

  async function llamarSiguiente(moduloId: string) {
    const turnos = cola?.turnos || [];
    const siguiente = turnos.find((t: any) => t.estado === "EN_ESPERA");
    if (!siguiente) {
      alert("No hay pacientes en espera");
      return;
    }
    await ejecutarAccion(siguiente.id, "LLAMADO", { modulo_id: moduloId });
  }

  async function toggleModulo(modulo: any) {
    const nuevoEstado = modulo.estado === "ACTIVO" ? "PAUSADO" : "ACTIVO";
    try {
      await apiClient.pausarModulo(sedeId, modulo.id, nuevoEstado);
      await cargarDatos();
    } catch (e: any) {
      alert(e?.response?.data?.error?.message || "Error al cambiar estado del módulo");
    }
  }

  if (cargando) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-14 w-14 border-4 border-blue-600 border-t-transparent mx-auto mb-4" />
          <p className="text-gray-700 font-semibold text-lg">Cargando panel de admisiones...</p>
        </div>
      </div>
    );
  }

  const turnos: any[] = cola?.turnos || [];
  const turnosActivos = turnos.filter(
    (t) => !["COMPLETADO", "ANULADO", "NO_SHOW"].includes(t.estado)
  );
  const enEsperaCount = turnos.filter((t) => t.estado === "EN_ESPERA").length;

  return (
    <div className="min-h-screen bg-gray-100">
      {/* ── Header ── */}
      <div className="bg-white shadow-sm px-6 py-4">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-lg">
              A
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Panel de Admisiones</h1>
              <p className="text-xs text-gray-500">
                {new Date().toLocaleDateString("es-CO", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {usuario?.nombre && (
              <span className="text-sm text-gray-600 font-medium hidden md:block">
                {usuario.nombre}
              </span>
            )}
            <button
              onClick={() => { localStorage.clear(); router.push("/login"); }}
              className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-semibold transition"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>

      {/* ── KPIs ── */}
      <div className="bg-white border-b shadow-sm px-6 py-3">
        <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: "Total hoy", valor: kpi?.totalTurnos ?? 0, color: "text-blue-600", dot: "bg-blue-500" },
            { label: "Completados", valor: kpi?.completados ?? 0, color: "text-green-600", dot: "bg-green-500" },
            { label: "En espera", valor: kpi?.enEspera ?? enEsperaCount, color: "text-yellow-600", dot: "bg-yellow-500" },
            { label: "No shows", valor: kpi?.noShows ?? 0, color: "text-red-600", dot: "bg-red-500" },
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

      {/* ── Navegación de vistas ── */}
      <div className="bg-white border-b px-6">
        <div className="max-w-7xl mx-auto flex">
          {[
            { id: "cola", label: `Cola activa (${turnosActivos.length})`, icon: "📋" },
            { id: "modulos", label: "Módulos", icon: "🏪" },
            { id: "historial", label: "Historial", icon: "📝" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setVista(t.id as Vista)}
              className={`px-6 py-3 font-semibold text-sm border-b-2 transition ${
                vista === t.id
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-6">
        {/* ── COLA GENERAL ── */}
        {vista === "cola" && (
          <div className="space-y-3">
            {turnosActivos.length === 0 ? (
              <div className="bg-white rounded-2xl shadow p-16 text-center">
                <p className="text-5xl mb-4">📭</p>
                <p className="text-xl font-semibold text-gray-400">
                  No hay pacientes activos en este momento
                </p>
                <p className="text-sm text-gray-400 mt-2">
                  Los turnos aparecerán aquí a medida que lleguen
                </p>
              </div>
            ) : (
              turnosActivos.map((turno) => (
                <TurnoCard
                  key={turno.id}
                  turno={turno}
                  accionando={accionando}
                  onAccion={ejecutarAccion}
                  onDerivar={ejecutarDerivar}
                  sedeId={sedeId}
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
                  <p className="text-4xl mb-3">🏪</p>
                  <p>No hay módulos configurados para esta sede</p>
                </div>
              ) : (
                modulos.map((modulo) => (
                  <ModuloCard
                    key={modulo.id}
                    modulo={modulo}
                    onLlamarSiguiente={() => llamarSiguiente(modulo.id)}
                    onToggle={() => toggleModulo(modulo)}
                  />
                ))
              )}
            </div>

            {/* Alerta de espera larga */}
            {(kpi?.pacientesEnEsperaLarga ?? 0) > 0 && (
              <div className="mt-6 bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3">
                <span className="text-2xl">⚠️</span>
                <div>
                  <p className="font-bold text-red-800">
                    {kpi.pacientesEnEsperaLarga} paciente(s) llevan más de 20 minutos esperando
                  </p>
                  <p className="text-sm text-red-600">
                    Revise la cola y atiéndalos con prioridad
                  </p>
                </div>
                <button
                  onClick={() => setVista("cola")}
                  className="ml-auto bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-red-700"
                >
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
              <h2 className="font-bold text-gray-800">
                Actividad reciente (última hora)
              </h2>
              <button
                onClick={cargarHistorial}
                className="text-blue-600 text-sm font-semibold hover:text-blue-700 flex items-center gap-1"
              >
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
                  <div
                    key={idx}
                    className="px-6 py-3 flex items-center gap-4 hover:bg-gray-50 transition"
                  >
                    <span className="text-xs text-gray-400 w-14 shrink-0 font-mono">
                      {new Date(ev.timestamp).toLocaleTimeString("es-CO", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <span className="font-mono font-bold text-blue-700 w-20 shrink-0 text-sm">
                      {ev.turno_codigo}
                    </span>
                    <span className="text-sm text-gray-700 flex-1 truncate">
                      {ev.paciente}
                    </span>
                    <span className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-full shrink-0">
                      {ev.accion?.replace(/_/g, " ")}
                    </span>
                    <span className="text-xs text-gray-400 shrink-0 hidden md:block">
                      {ev.usuario}
                    </span>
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

// ─── Componente: Tarjeta de turno ─────────────────────────────────────────────
function TurnoCard({
  turno,
  accionando,
  onAccion,
  onDerivar,
  sedeId,
}: {
  turno: any;
  accionando: string | null;
  onAccion: (id: string, estado: string, extra?: Record<string, unknown>) => Promise<void>;
  onDerivar: (id: string, consultorioId: string) => Promise<void>;
  sedeId: string;
}) {
  const [mostrarDerivar, setMostrarDerivar] = useState(false);
  const [consultorios, setConsultorios] = useState<any[]>([]);
  const [consultorioSel, setConsultorioSel] = useState("");
  const [cargandoConsultorios, setCargandoConsultorios] = useState(false);

  const minutosEspera = Math.floor(
    (Date.now() - new Date(turno.creado_en).getTime()) / 60000
  );
  const esTarde = minutosEspera > 20 && turno.estado === "EN_ESPERA";
  const ocupado =
    accionando !== null &&
    (accionando.startsWith(turno.id) || accionando === turno.id + "DERIVAR");

  async function abrirDerivar() {
    setMostrarDerivar((v) => !v);
    if (!consultorios.length) {
      setCargandoConsultorios(true);
      try {
        const res = await apiClient.getConsultorios(sedeId);
        setConsultorios(res?.data || []);
      } catch {
        setConsultorios([]);
      } finally {
        setCargandoConsultorios(false);
      }
    }
  }

  async function confirmarDerivar() {
    if (!consultorioSel) {
      alert("Seleccione un consultorio de destino");
      return;
    }
    await onDerivar(turno.id, consultorioSel);
    setMostrarDerivar(false);
    setConsultorioSel("");
  }

  const nombrePaciente =
    turno.paciente?.nombre_completo ||
    turno.paciente_nombre ||
    "—";

  return (
    <div
      className={`bg-white rounded-xl shadow border-l-4 p-5 transition ${
        turno.es_prioritario
          ? "border-yellow-500"
          : esTarde
          ? "border-red-400"
          : turno.estado === "COMPLETADO"
          ? "border-gray-200 opacity-60"
          : "border-gray-200"
      }`}
    >
      {/* Fila principal */}
      <div className="flex items-start gap-4">
        {/* Código y datos */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-2xl font-bold font-mono text-blue-700">
              {turno.codigo_turno}
            </span>
            {turno.es_prioritario && (
              <span className="bg-yellow-100 text-yellow-800 text-xs font-bold px-2 py-0.5 rounded-full border border-yellow-300">
                ⭐ {turno.tipo_prioridad?.replace(/_/g, " ") || "Prioritario"}
              </span>
            )}
            <span
              className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                ESTADO_COLORES[turno.estado] || "bg-gray-100 text-gray-500"
              }`}
            >
              {ESTADO_LABELS[turno.estado] || turno.estado}
            </span>
            {turno.tipo_cola === "CONSULTORIO" && (
              <span className="bg-teal-100 text-teal-700 text-xs px-2 py-0.5 rounded-full border border-teal-200">
                Directo consultorio
              </span>
            )}
          </div>
          <p className="font-semibold text-gray-900 truncate">{nombrePaciente}</p>
          <p className="text-sm text-gray-500">{turno.tipo_servicio}</p>
          {turno.tiene_cita && turno.numero_cita && (
            <p className="text-xs text-gray-400 mt-0.5">
              Cita: <span className="font-mono">{turno.numero_cita}</span>
            </p>
          )}
        </div>

        {/* Tiempo y turno */}
        <div className="text-right shrink-0">
          <p
            className={`text-xl font-bold tabular-nums ${
              esTarde ? "text-red-600" : "text-gray-400"
            }`}
          >
            {minutosEspera}m
          </p>
          <p className="text-xs text-gray-400">espera</p>
          {esTarde && (
            <p className="text-xs font-bold text-red-500 mt-1">⚠️ Demorado</p>
          )}
        </div>
      </div>

      {/* Acciones según estado */}
      <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-gray-100">
        {turno.estado === "EN_ESPERA" && (
          <>
            <BtnAccion
              variante="primario"
              deshabilitado={ocupado}
              onClick={() => onAccion(turno.id, "LLAMADO")}
            >
              📢 Llamar
            </BtnAccion>
            <BtnAccion
              variante="peligro"
              deshabilitado={ocupado}
              onClick={() => onAccion(turno.id, "NO_SHOW")}
            >
              No show
            </BtnAccion>
          </>
        )}

        {turno.estado === "LLAMADO" && (
          <>
            <BtnAccion
              variante="exito"
              deshabilitado={ocupado}
              onClick={() => onAccion(turno.id, "LLEGO_ADMISIONES")}
            >
              ✅ Llegó
            </BtnAccion>
            <BtnAccion
              variante="secundario"
              deshabilitado={ocupado}
              onClick={() => onAccion(turno.id, "EN_ESPERA")}
            >
              Devolver a espera
            </BtnAccion>
            <BtnAccion
              variante="peligro"
              deshabilitado={ocupado}
              onClick={() => onAccion(turno.id, "NO_SHOW")}
            >
              No show
            </BtnAccion>
          </>
        )}

        {turno.estado === "LLEGO_ADMISIONES" && (
          <BtnAccion
            variante="morado"
            deshabilitado={ocupado}
            onClick={() => onAccion(turno.id, "EN_ADMISIONES")}
          >
            Iniciar atención en módulo
          </BtnAccion>
        )}

        {turno.estado === "EN_ADMISIONES" && (
          <>
            <BtnAccion
              variante="cyan"
              deshabilitado={ocupado}
              onClick={() => onAccion(turno.id, "REGISTRADO")}
            >
              ✓ Registrar y finalizar
            </BtnAccion>
            <BtnAccion
              variante="secundario"
              deshabilitado={ocupado}
              onClick={() => onAccion(turno.id, "EN_ESPERA")}
            >
              Devolver a cola
            </BtnAccion>
          </>
        )}

        {turno.estado === "REGISTRADO" && (
          <BtnAccion
            variante="teal"
            deshabilitado={ocupado}
            onClick={abrirDerivar}
          >
            🏥 Derivar a consultorio
          </BtnAccion>
        )}

        {ocupado && (
          <span className="text-xs text-gray-400 self-center ml-1">Procesando...</span>
        )}
      </div>

      {/* Panel inline para derivar */}
      {mostrarDerivar && (
        <div className="mt-3 bg-blue-50 rounded-xl p-4 border border-blue-200">
          <p className="text-sm font-semibold text-gray-700 mb-3">
            Seleccionar consultorio de destino:
          </p>
          {cargandoConsultorios ? (
            <p className="text-sm text-gray-400">Cargando consultorios...</p>
          ) : (
            <>
              <select
                value={consultorioSel}
                onChange={(e) => setConsultorioSel(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm mb-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="">-- Seleccionar consultorio --</option>
                {consultorios.map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                    {c.especialidad ? ` — ${c.especialidad}` : ""}
                    {c.profesional ? ` (${c.profesional})` : ""}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button
                  onClick={confirmarDerivar}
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

// ─── Componente: Tarjeta de módulo ────────────────────────────────────────────
function ModuloCard({
  modulo,
  onLlamarSiguiente,
  onToggle,
}: {
  modulo: any;
  onLlamarSiguiente: () => void;
  onToggle: () => void;
}) {
  const activo = modulo.estado === "ACTIVO";

  return (
    <div
      className={`bg-white rounded-2xl shadow-md p-6 border-2 transition ${
        activo ? "border-green-300" : "border-gray-200"
      }`}
    >
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900">{modulo.nombre}</h3>
          {modulo.usuario && (
            <p className="text-xs text-gray-400 mt-0.5">{modulo.usuario.nombre}</p>
          )}
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-bold ${
            activo
              ? "bg-green-100 text-green-700"
              : "bg-gray-100 text-gray-500"
          }`}
        >
          {activo ? "● Activo" : "⏸ Pausado"}
        </span>
      </div>

      {modulo.turno_actual ? (
        <div className="bg-blue-50 rounded-xl p-4 mb-4 border border-blue-100">
          <p className="text-xs text-gray-500 mb-1 font-medium uppercase tracking-wide">
            Atendiendo ahora
          </p>
          <p className="text-3xl font-bold text-blue-700 font-mono">
            {modulo.turno_actual.codigo_turno}
          </p>
          <p className="text-sm text-gray-600 mt-1">
            {modulo.turno_actual.paciente_nombre}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {modulo.turno_actual.duracion_minutos}m en atención
          </p>
        </div>
      ) : (
        <div className="bg-gray-50 rounded-xl p-4 mb-4 text-center text-gray-400 text-sm">
          Sin paciente en este momento
        </div>
      )}

      <div className="space-y-2">
        {activo && (
          <button
            onClick={onLlamarSiguiente}
            className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 transition text-sm"
          >
            📢 Llamar siguiente
          </button>
        )}
        <button
          onClick={onToggle}
          className={`w-full py-2.5 rounded-xl font-semibold text-sm transition border ${
            activo
              ? "border-orange-300 text-orange-600 hover:bg-orange-50"
              : "border-green-300 text-green-600 hover:bg-green-50"
          }`}
        >
          {activo ? "⏸ Pausar módulo" : "▶ Activar módulo"}
        </button>
      </div>
    </div>
  );
}

// ─── Componente: Botón de acción ──────────────────────────────────────────────
function BtnAccion({
  variante,
  onClick,
  deshabilitado,
  children,
}: {
  variante: string;
  onClick: () => void;
  deshabilitado: boolean;
  children: React.ReactNode;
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
      className={`px-4 py-1.5 rounded-lg font-semibold text-sm transition disabled:opacity-40 disabled:cursor-not-allowed ${
        estilos[variante] || estilos.secundario
      }`}
    >
      {children}
    </button>
  );
}
