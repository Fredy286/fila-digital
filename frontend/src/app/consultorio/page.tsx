"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api";
import { useWebSocket } from "@/hooks/useWebSocket";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmDialog";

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
  const toast = useToast();
  const confirm = useConfirm();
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
      const data = response?.data || response;
      setPendientes(data);
      // Sincronizar turno en atención con la BD (fuente de verdad)
      setTurnoEnAtencion((prev: any) => {
        const next = data?.en_atencion || null;
        if (!next) return null;
        if (prev?.id === next.id) return prev; // mismo turno — no cambiar para no resetear cronómetro
        return next;
      });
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

  useEffect(() => {
    if (!turnoEnAtencion) { setCronometro(0); return; }
    // Inicializar desde el tiempo real de atención si viene de la API
    setCronometro(turnoEnAtencion.tiempo_atencion_segundos || 0);
    const intervalo = setInterval(() => setCronometro((c) => c + 1), 1000);
    return () => clearInterval(intervalo);
  }, [turnoEnAtencion?.id]); // solo cuando cambia el turno, no en cada re-render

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
      toast.success("Paciente llamado al consultorio");
    } catch (e: any) {
      toast.error(e?.message || "Error al llamar paciente");
    } finally {
      setAccionando(false);
    }
  }

  async function iniciarAtencion(turno: any) {
    if (!consultorioId) return;
    setAccionando(true);
    try {
      await apiClient.iniciarConsultorioTurno(consultorioId, turno.id);
      // cargarPendientes restaurará turnoEnAtencion desde la API con el tiempo correcto
      await cargarPendientes();
      toast.success(`Atención iniciada — ${turno.codigo_turno}`);
    } catch (e: any) {
      toast.error(e?.message || "Error al iniciar atención");
    } finally {
      setAccionando(false);
    }
  }

  async function volverALlamar(turno: any) {
    setAccionando(true);
    try {
      await apiClient.reLlamarTurno(turno.id);
      toast.success(`Turno ${turno.codigo_turno} llamado nuevamente`);
    } catch (e: any) {
      toast.error(e?.message || "Error al volver a llamar");
    } finally {
      setAccionando(false);
    }
  }

  async function completarAtencion() {
    if (!turnoEnAtencion || !consultorioId) return;
    const ok = await confirm({
      title: "Completar atención",
      message: `¿Confirma que la atención del turno ${turnoEnAtencion.codigo_turno} ha finalizado?`,
      confirmLabel: "Completar",
      variant: "info",
    });
    if (!ok) return;
    setAccionando(true);
    try {
      const codigo = turnoEnAtencion.codigo_turno;
      await apiClient.completarConsultorioTurno(consultorioId, turnoEnAtencion.id);
      setTurnoEnAtencion(null);
      setObservacion("");
      setMostrarObs(false);
      await cargarPendientes();
      toast.success(`Atención completada — ${codigo}`);
    } catch (e: any) {
      toast.error(e?.message || "Error al completar atención");
    } finally {
      setAccionando(false);
    }
  }

  async function devolverAdmisiones(turnoId: string, codigoTurno: string) {
    const ok = await confirm({
      title: "Devolver a admisiones",
      message: "¿Devolver este paciente a la cola de admisiones? Puede agregar una observación antes.",
      confirmLabel: "Devolver",
      cancelLabel: "Cancelar",
      variant: "warning",
    });
    if (!ok) return;
    setAccionando(true);
    try {
      await apiClient.devolverTurno(turnoId, {
        razon_devolucion: observacion || "Devuelto al área de admisiones para re-evaluación",
        observacion: observacion || undefined,
      });
      if (turnoEnAtencion?.id === turnoId) {
        setTurnoEnAtencion(null);
        setObservacion("");
      }
      await cargarPendientes();
      toast.info(`Turno ${codigoTurno} devuelto a admisiones`);
    } catch (e: any) {
      toast.error(e?.message || "Error al devolver turno");
    } finally {
      setAccionando(false);
    }
  }

  if (cargando) {
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center">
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
      <div className="min-h-screen bg-transparent">
        <div className="bg-white shadow-sm px-6 py-4">
          <div className="max-w-5xl mx-auto flex justify-between items-center">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gray-300 rounded-lg flex items-center justify-center text-white font-bold text-lg">C</div>
              <div>
                <h1 className="text-xl font-bold text-gray-900">Panel de Consultorio</h1>
                <p className="text-xs text-gray-500">Sin consultorio activo</p>
              </div>
            </div>
            <button
              onClick={async () => {
                const ok = await confirm({
                  title: "Cerrar sesión",
                  message: "¿Desea cerrar la sesión?",
                  confirmLabel: "Cerrar sesión",
                  variant: "danger",
                });
                if (ok) { localStorage.clear(); router.push("/login"); }
              }}
              className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-semibold transition"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
        <div className="max-w-5xl mx-auto p-6">
          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-8 text-center mb-6">
            <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-amber-900 mb-2">Consultorio no asignado</h2>
            <p className="text-amber-700 text-sm max-w-sm mx-auto leading-relaxed">
              Su usuario no tiene un consultorio activo asignado para este momento. El coordinador deberá asignarle un consultorio para que pueda atender pacientes.
            </p>
            <p className="text-amber-600 text-xs mt-3">Puede cerrar sesión o esperar a que le asignen un consultorio — esta pantalla se actualizará automáticamente.</p>
          </div>

          <div className="bg-white rounded-xl shadow p-6">
            <h3 className="font-bold text-gray-700 mb-3 flex items-center gap-2">
              <span>📋</span> Información
            </h3>
            <ul className="text-sm text-gray-600 space-y-2">
              <li className="flex items-start gap-2">
                <span className="text-green-600 mt-0.5">✓</span>
                <span>Su sesión está activa. No necesita volver a iniciar sesión.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-600 mt-0.5">✓</span>
                <span>Cuando el coordinador le asigne un consultorio, la lista de pacientes aparecerá aquí automáticamente.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-amber-600 mt-0.5">!</span>
                <span>Si cree que esto es un error, contacte al coordinador de sede.</span>
              </li>
            </ul>
            <button
              onClick={cargarPendientes}
              className="mt-4 flex items-center gap-2 text-blue-600 text-sm font-semibold hover:text-blue-800 transition"
            >
              🔄 Verificar ahora
            </button>
          </div>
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
    <div className="min-h-screen bg-transparent">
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
                {pendientes.consultorio?.especialidad || ""}
                {pendientes.consultorio?.especialidad && " · "}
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
              onClick={async () => {
                const ok = await confirm({
                  title: "Cerrar sesión",
                  message: "¿Desea cerrar la sesión del consultorio?",
                  confirmLabel: "Cerrar sesión",
                  variant: "danger",
                });
                if (ok) { localStorage.clear(); router.push("/login"); }
              }}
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

            <div className="bg-white rounded-xl p-4 mb-5 border border-green-200 space-y-1">
              <p className="font-bold text-gray-900 text-lg">{turnoEnAtencion.paciente_nombre}</p>
              {turnoEnAtencion.paciente_documento && (
                <p className="text-sm text-gray-600">{turnoEnAtencion.paciente_documento}</p>
              )}
              {turnoEnAtencion.paciente_fecha_nacimiento && (
                <p className="text-sm text-gray-500">
                  Fecha nac:{" "}
                  {new Date(turnoEnAtencion.paciente_fecha_nacimiento).toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" })}
                </p>
              )}
              <p className="text-sm text-gray-500">{turnoEnAtencion.tipo_servicio}</p>
              {turnoEnAtencion.numero_cita && (
                <p className="text-xs text-gray-400">N° cita: {turnoEnAtencion.numero_cita}</p>
              )}
              {turnoEnAtencion.observaciones && (
                <p className="text-xs text-blue-700 bg-blue-50 rounded px-2 py-1 mt-1">
                  {turnoEnAtencion.observaciones}
                </p>
              )}
              <p className="text-xs text-gray-400">
                Esperó {turnoEnAtencion.tiempo_espera_minutos}m antes de ser atendido
              </p>
            </div>

            {mostrarObs && (
              <div className="mb-4">
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  Observaciones internas:
                </label>
                <textarea
                  value={observacion}
                  onChange={(e) => setObservacion(e.target.value)}
                  rows={2}
                  placeholder="Notas internas (no visibles al paciente)..."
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
                ✓ Finalizar atención
              </button>
              <button
                onClick={() =>
                  devolverAdmisiones(
                    turnoEnAtencion.id,
                    turnoEnAtencion.codigo_turno
                  )
                }
                disabled={accionando}
                className="px-5 py-3 border-2 border-orange-400 text-orange-600 font-bold rounded-xl hover:bg-orange-50 transition disabled:opacity-50"
              >
                ↩ Devolver a admisiones
              </button>
              <button
                onClick={() => setMostrarObs((v) => !v)}
                className="px-5 py-3 border border-gray-300 text-gray-600 font-semibold rounded-xl hover:bg-gray-50 transition text-sm"
              >
                📝 {mostrarObs ? "Ocultar obs." : "Observaciones"}
              </button>
            </div>
          </div>
        ) : (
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

        {/* ── Llamar siguiente ── */}
        {/* Bloqueado si hay consulta activa O ya hay un paciente llamado esperando */}
        {(turnoEnAtencion || llamados.length > 0) && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 text-sm text-amber-800 font-medium flex items-center gap-2">
            <span>⚠️</span>
            {turnoEnAtencion
              ? "Finalice la consulta actual antes de llamar al siguiente paciente."
              : `Hay un paciente llamado esperando confirmación. Confirme su llegada o márquelo como no presentado.`}
          </div>
        )}
        <div className="flex gap-3">
          <button
            onClick={llamarSiguiente}
            disabled={accionando || derivados.length === 0 || !!turnoEnAtencion || llamados.length > 0}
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

        {/* ── Llamados (en camino) ── */}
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
                  onLlego={() => iniciarAtencion(turno)}
                  onVolverLlamar={() => volverALlamar(turno)}
                  onDevolver={() =>
                    devolverAdmisiones(turno.id, turno.codigo_turno)
                  }
                  accionando={accionando}
                />
              ))}
            </div>
          </div>
        )}

        {/* ── Pendientes en cola ── */}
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
                  onLlego={() => iniciarAtencion(turno)}
                  onVolverLlamar={() => volverALlamar(turno)}
                  onDevolver={() =>
                    devolverAdmisiones(turno.id, turno.codigo_turno)
                  }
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

// ─── PacienteCard ─────────────────────────────────────────────────────────────
function PacienteCard({
  turno,
  onLlego,
  onVolverLlamar,
  onDevolver,
  accionando,
}: {
  turno: any;
  onLlego: () => void;
  onVolverLlamar: () => void;
  onDevolver: () => void;
  accionando: boolean;
}) {
  const fechaNac = turno.paciente_fecha_nacimiento
    ? new Date(turno.paciente_fecha_nacimiento).toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" })
    : null;

  return (
    <div
      className={`bg-white rounded-xl border-l-4 p-4 shadow-sm ${
        turno.es_prioritario ? "border-yellow-500" : "border-gray-200"
      }`}
    >
      <div className="flex items-start gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="font-bold font-mono text-blue-700 text-lg">{turno.codigo_turno}</span>
            {turno.es_prioritario && (
              <span className="text-xs bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded-full border border-yellow-300 font-semibold">⭐</span>
            )}
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${ESTADO_COLORES[turno.estado] || "bg-gray-100 text-gray-500"}`}>
              {ESTADO_LABELS[turno.estado] || turno.estado}
            </span>
          </div>
          <p className="font-semibold text-gray-900">{turno.paciente_nombre}</p>
          {turno.paciente_documento && (
            <p className="text-xs text-gray-500">{turno.paciente_documento}</p>
          )}
          {fechaNac && <p className="text-xs text-gray-400">Fecha nac: {fechaNac}</p>}
          <p className="text-xs text-gray-400 mt-0.5">
            {turno.tipo_servicio}
            {turno.numero_cita && ` · Cita: ${turno.numero_cita}`}
            {` · ${turno.tiempo_espera_minutos}m esperando`}
          </p>
          {turno.observaciones && (
            <p className="text-xs text-blue-600 bg-blue-50 rounded px-2 py-0.5 mt-1">
              {turno.observaciones}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 shrink-0">
          {turno.estado === "LLAMADO_CONSULTORIO" && (
            <>
              <button
                onClick={onLlego}
                disabled={accionando}
                className="px-3 py-2 bg-green-600 text-white rounded-lg font-semibold text-sm hover:bg-green-700 disabled:opacity-50 transition"
              >
                ✅ Llegó — Iniciar
              </button>
              <button
                onClick={onVolverLlamar}
                disabled={accionando}
                className="px-3 py-2 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700 disabled:opacity-50 transition"
              >
                🔊 Volver a llamar
              </button>
            </>
          )}
          {turno.estado === "LLEGO_CONSULTORIO" && (
            <button
              onClick={onLlego}
              disabled={accionando}
              className="px-3 py-2 bg-green-600 text-white rounded-lg font-semibold text-sm hover:bg-green-700 disabled:opacity-50 transition"
            >
              ▶ Iniciar atención
            </button>
          )}
          <button
            onClick={onDevolver}
            disabled={accionando}
            className="px-3 py-2 border border-orange-300 text-orange-600 rounded-lg font-semibold text-sm hover:bg-orange-50 disabled:opacity-50 transition"
            title="Devolver a admisiones"
          >
            ↩ Devolver
          </button>
        </div>
      </div>
    </div>
  );
}
