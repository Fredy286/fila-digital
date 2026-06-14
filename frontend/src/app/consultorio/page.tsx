"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api";
import { useWebSocket } from "@/hooks/useWebSocket";

const ESTADO_COLORES: Record<string, string> = {
  DERIVADO_CONSULTORIO: "bg-teal-100 text-teal-800 border-teal-300",
  LLAMADO_CONSULTORIO: "bg-blue-100 text-blue-800 border-blue-300",
  LLEGO_CONSULTORIO: "bg-indigo-100 text-indigo-800 border-indigo-300",
  EN_CONSULTA: "bg-green-100 text-green-800 border-green-300",
};

const ESTADO_LABELS: Record<string, string> = {
  DERIVADO_CONSULTORIO: "Pendiente",
  LLAMADO_CONSULTORIO: "Llamado",
  LLEGO_CONSULTORIO: "Llegó",
  EN_CONSULTA: "En consulta",
};

export default function ConsultorioPage() {
  const router = useRouter();
  const [sedeId, setSedeId] = useState("");
  const [pendientes, setPendientes] = useState<any>(null);
  const [turnoEnAtencion, setTurnoEnAtencion] = useState<any>(null);
  const [cargando, setCargando] = useState(true);
  const [cronometro, setCronometro] = useState(0);
  const [accionando, setAccionando] = useState(false);
  const [observacion, setObservacion] = useState("");
  const [mostrarObs, setMostrarObs] = useState(false);

  useEffect(() => {
    const sid = localStorage.getItem("sedeId");
    if (sid) setSedeId(sid);
    else router.push("/login");
  }, [router]);

  const cargarPendientes = useCallback(async () => {
    if (!sedeId) return;
    try {
      const response = await apiClient.getPendientesConsultorio(sedeId);
      setPendientes(response?.data || response);
    } catch (e) {
      console.error("Error cargando pendientes", e);
    } finally {
      setCargando(false);
    }
  }, [sedeId]);

  useWebSocket({
    sedeId,
    onTurnoNuevo: cargarPendientes,
    onTurnoEstadoCambio: cargarPendientes,
  });

  useEffect(() => {
    if (!sedeId) return;
    cargarPendientes();
    const intervalo = setInterval(cargarPendientes, 30000);
    return () => clearInterval(intervalo);
  }, [sedeId, cargarPendientes]);

  // Cronómetro de atención
  useEffect(() => {
    if (!turnoEnAtencion) { setCronometro(0); return; }
    const intervalo = setInterval(() => setCronometro((c) => c + 1), 1000);
    return () => clearInterval(intervalo);
  }, [turnoEnAtencion]);

  function formatCronometro(s: number) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0)
      return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }

  const consultorioId = pendientes?.consultorio?.id;

  async function llamarSiguiente() {
    if (!consultorioId) return;
    setAccionando(true);
    try {
      await apiClient.llamarPacienteConsultorio(consultorioId);
      await cargarPendientes();
    } catch (e: any) {
      alert(e?.response?.data?.error?.message || "Error al llamar paciente");
    } finally {
      setAccionando(false);
    }
  }

  async function marcarLlego(turno: any) {
    setAccionando(true);
    try {
      await apiClient.cambiarEstadoTurno(turno.id, {
        nuevo_estado: "LLEGO_CONSULTORIO",
      });
      await cargarPendientes();
    } catch (e: any) {
      alert(e?.response?.data?.error?.message || "Error");
    } finally {
      setAccionando(false);
    }
  }

  async function iniciarAtencion(turno: any) {
    if (!consultorioId) return;
    setAccionando(true);
    try {
      await apiClient.iniciarConsultorioTurno(consultorioId, turno.id);
      setTurnoEnAtencion(turno);
      setCronometro(0);
      await cargarPendientes();
    } catch (e: any) {
      alert(e?.response?.data?.error?.message || "Error al iniciar atención");
    } finally {
      setAccionando(false);
    }
  }

  async function completarAtencion() {
    if (!turnoEnAtencion || !consultorioId) return;
    setAccionando(true);
    try {
      await apiClient.completarConsultorioTurno(consultorioId, turnoEnAtencion.id);
      setTurnoEnAtencion(null);
      setObservacion("");
      setMostrarObs(false);
      await cargarPendientes();
    } catch (e: any) {
      alert(e?.response?.data?.error?.message || "Error al completar atención");
    } finally {
      setAccionando(false);
    }
  }

  async function devolverAdmisiones(turnoId: string) {
    if (!window.confirm("¿Devolver este paciente a admisiones?")) return;
    setAccionando(true);
    try {
      await apiClient.devolverTurno(turnoId, {
        observacion: observacion || "Devuelto desde consultorio",
      });
      if (turnoEnAtencion?.id === turnoId) {
        setTurnoEnAtencion(null);
        setObservacion("");
      }
      await cargarPendientes();
    } catch (e: any) {
      alert(e?.response?.data?.error?.message || "Error al devolver turno");
    } finally {
      setAccionando(false);
    }
  }

  if (cargando) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-14 w-14 border-4 border-green-600 border-t-transparent mx-auto mb-4" />
          <p className="text-gray-700 font-semibold text-lg">
            Cargando panel de consultorio...
          </p>
        </div>
      </div>
    );
  }

  if (!pendientes) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="bg-white rounded-2xl shadow p-10 text-center max-w-md">
          <p className="text-4xl mb-4">⚠️</p>
          <p className="text-xl font-semibold text-gray-700 mb-2">
            Sin consultorio asignado
          </p>
          <p className="text-gray-500 text-sm mb-6">
            Su usuario no tiene un consultorio asignado. Contacte al
            administrador.
          </p>
          <button
            onClick={() => { localStorage.clear(); router.push("/login"); }}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg font-semibold hover:bg-blue-700"
          >
            Volver al inicio
          </button>
        </div>
      </div>
    );
  }

  const listaEspera: any[] = pendientes?.pendientes || [];
  const llamados = listaEspera.filter(
    (t) => t.estado === "LLAMADO_CONSULTORIO" || t.estado === "LLEGO_CONSULTORIO"
  );
  const derivados = listaEspera.filter(
    (t) => t.estado === "DERIVADO_CONSULTORIO"
  );

  return (
    <div className="min-h-screen bg-gray-100">
      {/* ── Header ── */}
      <div className="bg-white shadow-sm px-6 py-4">
        <div className="max-w-5xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-green-600 rounded-lg flex items-center justify-center text-white font-bold text-lg">
              C
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">
                {pendientes.consultorio?.nombre || "Consultorio"}
              </h1>
              <p className="text-xs text-gray-500">
                {pendientes.consultorio?.especialidad || ""}{" "}
                {pendientes.consultorio?.especialidad && "·"}{" "}
                {new Date().toLocaleTimeString("es-CO", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden md:block">
              <p className="text-sm font-semibold text-gray-700">
                {pendientes.total} pendiente{pendientes.total !== 1 ? "s" : ""}
              </p>
              <p className="text-xs text-gray-400">en cola</p>
            </div>
            <button
              onClick={() => { localStorage.clear(); router.push("/login"); }}
              className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-semibold transition"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto p-6 space-y-6">
        {/* ── Turno en atención ── */}
        {turnoEnAtencion ? (
          <div className="bg-gradient-to-br from-green-50 to-emerald-50 border-2 border-green-400 rounded-2xl p-6">
            <div className="flex items-start justify-between mb-4">
              <h2 className="text-lg font-bold text-green-800">
                En atención ahora
              </h2>
              <span className="bg-green-600 text-white text-xs font-bold px-3 py-1 rounded-full">
                EN CONSULTA
              </span>
            </div>

            <div className="grid grid-cols-2 gap-6 mb-6">
              <div>
                <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">
                  Turno
                </p>
                <p className="text-5xl font-bold text-green-700 font-mono">
                  {turnoEnAtencion.codigo_turno}
                </p>
                {turnoEnAtencion.es_prioritario && (
                  <span className="text-xs bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded-full border border-yellow-300 mt-2 inline-block">
                    ⭐ Prioritario
                  </span>
                )}
              </div>
              <div className="text-right">
                <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">
                  Duración
                </p>
                <p className="text-5xl font-bold text-gray-700 font-mono">
                  {formatCronometro(cronometro)}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-xl p-4 mb-5 border border-green-200">
              <p className="font-semibold text-gray-900 text-lg">
                {turnoEnAtencion.paciente_nombre}
              </p>
              <p className="text-sm text-gray-500 mt-1">
                {turnoEnAtencion.tipo_servicio}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                Esperó {turnoEnAtencion.tiempo_espera_minutos}m antes de ser atendido
              </p>
            </div>

            {/* Observaciones */}
            {mostrarObs && (
              <div className="mb-4">
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  Observaciones internas:
                </label>
                <textarea
                  value={observacion}
                  onChange={(e) => setObservacion(e.target.value)}
                  rows={2}
                  placeholder="Notas del médico (no visibles al paciente)..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-transparent"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                onClick={completarAtencion}
                disabled={accionando}
                className="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold py-3 rounded-xl transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                ✓ Completar atención
              </button>
              <button
                onClick={() => devolverAdmisiones(turnoEnAtencion.id)}
                disabled={accionando}
                className="px-5 py-3 border-2 border-orange-400 text-orange-600 font-bold rounded-xl hover:bg-orange-50 transition disabled:opacity-50"
              >
                ↩ Devolver a admisiones
              </button>
              <button
                onClick={() => setMostrarObs((v) => !v)}
                className="px-5 py-3 border border-gray-300 text-gray-600 font-semibold rounded-xl hover:bg-gray-50 transition text-sm"
              >
                📝 {mostrarObs ? "Ocultar" : "Observaciones"}
              </button>
            </div>
          </div>
        ) : (
          /* Sin turno en atención */
          <div className="bg-white rounded-2xl shadow p-8 text-center border-2 border-dashed border-gray-200">
            <p className="text-4xl mb-3">🩺</p>
            <p className="text-xl font-semibold text-gray-500">
              Ningún paciente en atención
            </p>
            <p className="text-sm text-gray-400 mt-1">
              Llame al siguiente paciente para comenzar
            </p>
          </div>
        )}

        {/* ── Botón llamar siguiente ── */}
        <div className="flex gap-3">
          <button
            onClick={llamarSiguiente}
            disabled={accionando || derivados.length === 0}
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 rounded-xl text-lg transition disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            📢 Llamar siguiente paciente
            {derivados.length > 0 && (
              <span className="ml-2 bg-white text-blue-600 text-sm font-bold px-2 py-0.5 rounded-full">
                {derivados.length}
              </span>
            )}
          </button>
          <button
            onClick={cargarPendientes}
            className="px-4 py-4 border border-gray-300 text-gray-600 rounded-xl hover:bg-gray-50 transition"
            title="Actualizar lista"
          >
            🔄
          </button>
        </div>

        {/* ── Pacientes llamados (esperando confirmación de llegada) ── */}
        {llamados.length > 0 && (
          <div>
            <h2 className="text-base font-bold text-gray-700 mb-3 flex items-center gap-2">
              <span className="w-2 h-2 bg-blue-500 rounded-full animate-pulse" />
              Llamados — esperando llegada ({llamados.length})
            </h2>
            <div className="space-y-2">
              {llamados.map((turno: any) => (
                <PacienteCard
                  key={turno.id}
                  turno={turno}
                  onMarcarLlego={() => marcarLlego(turno)}
                  onIniciar={() => iniciarAtencion(turno)}
                  onDevolver={() => devolverAdmisiones(turno.id)}
                  accionando={accionando}
                />
              ))}
            </div>
          </div>
        )}

        {/* ── Lista de pendientes ── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-gray-700 flex items-center gap-2">
              <span className="w-2 h-2 bg-yellow-500 rounded-full" />
              Pendientes en cola ({derivados.length})
            </h2>
          </div>

          {derivados.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-10 text-center text-gray-400">
              <p className="text-3xl mb-2">✅</p>
              <p>No hay pacientes pendientes en cola</p>
            </div>
          ) : (
            <div className="space-y-2">
              {derivados.map((turno: any) => (
                <PacienteCard
                  key={turno.id}
                  turno={turno}
                  onMarcarLlego={() => marcarLlego(turno)}
                  onIniciar={() => iniciarAtencion(turno)}
                  onDevolver={() => devolverAdmisiones(turno.id)}
                  accionando={accionando}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Componente: Tarjeta de paciente ──────────────────────────────────────────
function PacienteCard({
  turno,
  onMarcarLlego,
  onIniciar,
  onDevolver,
  accionando,
}: {
  turno: any;
  onMarcarLlego: () => void;
  onIniciar: () => void;
  onDevolver: () => void;
  accionando: boolean;
}) {
  const ESTADO_COLORES: Record<string, string> = {
    DERIVADO_CONSULTORIO: "bg-teal-100 text-teal-800 border-teal-300",
    LLAMADO_CONSULTORIO: "bg-blue-100 text-blue-800 border-blue-300",
    LLEGO_CONSULTORIO: "bg-indigo-100 text-indigo-800 border-indigo-300",
  };
  const ESTADO_LABELS: Record<string, string> = {
    DERIVADO_CONSULTORIO: "Pendiente",
    LLAMADO_CONSULTORIO: "Llamado",
    LLEGO_CONSULTORIO: "Llegó",
  };

  return (
    <div
      className={`bg-white rounded-xl border-l-4 p-4 flex items-center gap-4 shadow-sm ${
        turno.es_prioritario ? "border-yellow-500" : "border-gray-200"
      }`}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-bold font-mono text-blue-700 text-lg">
            {turno.codigo_turno}
          </span>
          {turno.es_prioritario && (
            <span className="text-xs bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded-full border border-yellow-300 font-semibold">
              ⭐
            </span>
          )}
          <span
            className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
              ESTADO_COLORES[turno.estado] || "bg-gray-100 text-gray-500"
            }`}
          >
            {ESTADO_LABELS[turno.estado] || turno.estado}
          </span>
        </div>
        <p className="font-semibold text-gray-900 truncate">
          {turno.paciente_nombre}
        </p>
        <p className="text-xs text-gray-400 mt-0.5">
          {turno.tipo_servicio} · {turno.tiempo_espera_minutos}m esperando
        </p>
      </div>

      <div className="flex gap-2 shrink-0">
        {turno.estado === "LLAMADO_CONSULTORIO" && (
          <button
            onClick={onMarcarLlego}
            disabled={accionando}
            className="px-3 py-2 bg-indigo-600 text-white rounded-lg font-semibold text-sm hover:bg-indigo-700 disabled:opacity-50 transition"
          >
            ✅ Llegó
          </button>
        )}
        {(turno.estado === "LLEGO_CONSULTORIO" ||
          turno.estado === "DERIVADO_CONSULTORIO") && (
          <button
            onClick={onIniciar}
            disabled={accionando}
            className="px-3 py-2 bg-green-600 text-white rounded-lg font-semibold text-sm hover:bg-green-700 disabled:opacity-50 transition"
          >
            ▶ Iniciar
          </button>
        )}
        <button
          onClick={onDevolver}
          disabled={accionando}
          className="px-3 py-2 border border-orange-300 text-orange-600 rounded-lg font-semibold text-sm hover:bg-orange-50 disabled:opacity-50 transition"
          title="Devolver a admisiones"
        >
          ↩
        </button>
      </div>
    </div>
  );
}
