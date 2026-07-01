"use client";

import { useState, useEffect } from "react";
import { apiClient } from "@/lib/api";

const TIPOS_DOC = [
  { value: "CC", label: "Cédula de Ciudadanía" },
  { value: "TI", label: "Tarjeta de Identidad" },
  { value: "CE", label: "Cédula de Extranjería" },
  { value: "PA", label: "Pasaporte" },
  { value: "RC", label: "Registro Civil" },
];

const DIAS_LABEL: Record<string, string> = {
  lunes: "Lunes", martes: "Martes", miercoles: "Miércoles", jueves: "Jueves",
  viernes: "Viernes", sabado: "Sábado", domingo: "Domingo",
};

type TipoAtencion = "CITA_PROGRAMADA" | "IR_ADMISIONES" | "";

const TIPOS_ATENCION: {
  value: TipoAtencion;
  label: string;
  icon: string;
  desc: string;
  detalle: string;
}[] = [
  {
    value: "CITA_PROGRAMADA",
    label: "Tengo cita programada",
    icon: "📅",
    desc: "Ya tengo una cita médica agendada",
    detalle: "Siéntese y espere — Admisiones registrará sus datos y lo asignará al consultorio correspondiente.",
  },
  {
    value: "IR_ADMISIONES",
    label: "Necesito ir a admisiones",
    icon: "🗣️",
    desc: "Consulta sin cita, trámite o información",
    detalle: "Pasará a la cola de admisiones y será llamado a una ventanilla.",
  },
];

export default function PacientePage() {
  const [sedeId, setSedeId] = useState("");
  const [sedeName, setSedeName] = useState("Centro Médico");
  const [paso, setPaso] = useState<"tipo" | "datos">("tipo");
  const [tipoAtencion, setTipoAtencion] = useState<TipoAtencion>("");
  const [numeroCita, setNumeroCita] = useState("");
  const [tipoServicio, setTipoServicio] = useState("");
  const [esPrioritario, setEsPrioritario] = useState(false);
  const [tipoPrioridad, setTipoPrioridad] = useState("");
  const [form, setForm] = useState({
    tipo_documento: "CC",
    numero_documento: "",
    nombre_completo: "",
    fecha_nacimiento: "",
    informacion_adicional: "",
    consentimiento: false,
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [turnoCreado, setTurnoCreado] = useState<any>(null);
  const [cargandoSede, setCargandoSede] = useState(true);
  const [atencion, setAtencion] = useState<{ abierto: boolean; horario_inicio: string; horario_fin: string; dias_atencion: string[] } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sid = params.get("sede_id");
    if (sid) {
      setSedeId(sid);
      setCargandoSede(false);
    } else {
      apiClient
        .sedeDefault()
        .then((res) => {
          setSedeId(res.data.id);
          setSedeName(res.data.nombre);
        })
        .catch(() => setError("No se pudo conectar con el sistema. Intente más tarde."))
        .finally(() => setCargandoSede(false));
    }
  }, []);

  // Verificar si la sede está atendiendo (horario + días); si no, se bloquea el formulario
  useEffect(() => {
    if (!sedeId) return;
    apiClient
      .getEstadoAtencion(sedeId)
      .then((res) => setAtencion(res.data))
      .catch(() => setAtencion(null));
  }, [sedeId]);

  async function crearTurno() {
    if (!form.consentimiento) {
      setError("Debe aceptar el tratamiento de datos personales.");
      return;
    }
    if (!form.numero_documento || !form.nombre_completo || !form.fecha_nacimiento) {
      setError("Por favor complete todos los campos obligatorios.");
      return;
    }
    setLoading(true);
    setError("");

    const tieneCita = tipoAtencion === "CITA_PROGRAMADA";

    // Mapear tipo de servicio
    let tipoServicioFinal = tipoServicio;
    if (!tipoServicioFinal) {
      tipoServicioFinal = tieneCita ? "Consulta externa programada" : "Trámites administrativos";
    }

    try {
      const res = await apiClient.crearTurno(sedeId, {
        tipo_documento: form.tipo_documento,
        numero_documento: form.numero_documento.trim(),
        nombre_completo: form.nombre_completo.trim().toUpperCase(),
        fecha_nacimiento: form.fecha_nacimiento,
        tipo_servicio: tipoServicioFinal,
        tiene_cita: tieneCita,
        numero_cita: tieneCita && numeroCita ? numeroCita : undefined,
        es_prioritario: esPrioritario,
        tipo_prioridad: esPrioritario && tipoPrioridad ? tipoPrioridad : "NINGUNO",
        informacion_adicional: form.informacion_adicional.trim() || undefined,
        consentimiento: true,
      });
      setTurnoCreado(res.data);
    } catch (e: any) {
      setError(e.message || "Error al registrar turno. Intente nuevamente.");
    } finally {
      setLoading(false);
    }
  }

  function resetear() {
    setTurnoCreado(null);
    setPaso("tipo");
    setTipoAtencion("");
    setNumeroCita("");
    setTipoServicio("");
    setEsPrioritario(false);
    setTipoPrioridad("");
    setForm({
      tipo_documento: "CC",
      numero_documento: "",
      nombre_completo: "",
      fecha_nacimiento: "",
      informacion_adicional: "",
      consentimiento: false,
    });
    setError("");
  }

  if (cargandoSede) {
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center">
        <p className="text-gray-500 text-lg">Conectando al sistema...</p>
      </div>
    );
  }

  if (error && !sedeId) {
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-sm text-center shadow border border-gray-100">
          <div className="text-5xl mb-4">⚠️</div>
          <h2 className="text-xl font-bold text-red-700 mb-2">Sistema no disponible</h2>
          <p className="text-gray-600">{error}</p>
        </div>
      </div>
    );
  }

  // Pantalla de éxito
  if (turnoCreado) {
    const esDirectoConsultorio = turnoCreado.tipo_cola === "CONSULTORIO_DIRECTO";
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center p-4 py-8">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-8 text-center">
          <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-10 h-10 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-1">¡Turno registrado!</h1>
          <p className="text-gray-500 mb-6">Su lugar ha sido reservado</p>

          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-2xl py-6 px-8 mb-6">
            <div className="text-blue-200 text-sm uppercase tracking-wider mb-1">Su turno</div>
            <div className="text-7xl font-black mb-3">{turnoCreado.codigo_turno}</div>
            {turnoCreado.es_prioritario && (
              <div className="bg-amber-400 text-amber-900 text-sm font-bold rounded-full px-3 py-1 inline-block mb-3">
                Atención prioritaria
              </div>
            )}
          </div>

          {turnoCreado.tiempo_estimado && (
            <div className="bg-gray-50 rounded-xl px-6 py-4 mb-4 text-left">
              <div className="text-gray-500 text-sm">Tiempo estimado de espera</div>
              <div className="text-2xl font-bold text-gray-900">{turnoCreado.tiempo_estimado} minutos</div>
            </div>
          )}

          <div className="bg-blue-50 rounded-xl px-5 py-4 text-left">
            <div className="text-blue-700 font-semibold text-sm mb-2">¿Qué hacer ahora?</div>
            {esDirectoConsultorio ? (
              <>
                <p className="text-gray-700 text-sm leading-relaxed font-semibold mb-1">
                  Tome asiento en la sala de espera.
                </p>
                <p className="text-gray-600 text-sm leading-relaxed">
                  El personal de admisiones registrará sus datos y lo asignará al consultorio correspondiente. No necesita pasar por ninguna ventanilla.
                </p>
              </>
            ) : (
              <>
                <p className="text-gray-700 text-sm leading-relaxed font-semibold mb-1">
                  Tome asiento y espere ser llamado.
                </p>
                <p className="text-gray-600 text-sm leading-relaxed">
                  Cuando su turno sea llamado, acérquese al módulo de admisiones indicado en la pantalla. Tenga a mano su documento de identidad.
                </p>
              </>
            )}
            <p className="text-gray-400 text-xs mt-2">
              Si es llamado y no se presenta, su turno puede ser cancelado.
            </p>
          </div>

          <button onClick={resetear} className="mt-6 text-blue-600 text-sm underline hover:text-blue-800 transition">
            Registrar otro paciente
          </button>
        </div>
      </div>
    );
  }

  if (atencion && !atencion.abierto) {
    const dias = (atencion.dias_atencion || []).map((k) => DIAS_LABEL[k] || k).join(", ");
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl shadow-xl border border-gray-100 w-full max-w-md p-8 text-center">
          <div className="w-20 h-20 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-5">
            <span className="text-4xl">🕐</span>
          </div>
          <h1 className="text-2xl font-black text-gray-800 mb-2">Fuera de horario de atención</h1>
          <p className="text-gray-500 mb-5">En este momento no es posible solicitar un turno. Por favor acérquese dentro del horario de atención.</p>
          <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4 text-left space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-gray-500 text-sm">Horario</span>
              <span className="font-mono font-bold text-blue-700">{atencion.horario_inicio} — {atencion.horario_fin}</span>
            </div>
            {dias && (
              <div className="flex justify-between items-start gap-3">
                <span className="text-gray-500 text-sm shrink-0">Días</span>
                <span className="font-semibold text-gray-700 text-sm text-right">{dias}</span>
              </div>
            )}
          </div>
          <button onClick={() => window.location.reload()} className="mt-6 w-full py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 transition">
            Actualizar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-transparent flex flex-col items-center justify-center p-4 py-8 overflow-hidden">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-24 -left-24 w-80 h-80 rounded-full bg-blue-200/40 blur-3xl" />
        <div className="absolute -bottom-20 -right-20 w-72 h-72 rounded-full bg-indigo-200/40 blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-40 rounded-full bg-blue-100/30 blur-2xl" />
      </div>

      <div className="text-center mb-6 relative">
        <div className="w-14 h-14 bg-blue-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
          <svg className="w-7 h-7 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
          </svg>
        </div>
        <h1 className="text-gray-900 font-bold text-xl">Solicitud de atención</h1>
        <p className="text-gray-500 text-sm mt-0.5">{sedeName}</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 w-full max-w-md overflow-hidden relative">

        {/* Paso 1: Tipo de atención */}
        {paso === "tipo" && (
          <div className="p-6">
            <h2 className="text-lg font-bold text-gray-900 mb-1">¿Cuál es el motivo de su visita?</h2>
            <p className="text-gray-500 text-sm mb-5">Seleccione una opción para continuar</p>

            <div className="space-y-3 mb-5">
              {TIPOS_ATENCION.map((t) => (
                <button
                  key={t.value}
                  onClick={() => setTipoAtencion(t.value)}
                  className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
                    tipoAtencion === t.value
                      ? "border-blue-600 bg-blue-50 shadow-sm"
                      : "border-gray-200 hover:border-blue-300 hover:bg-blue-50/30"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span className="text-2xl shrink-0 mt-0.5">{t.icon}</span>
                    <div className="flex-1">
                      <div className="font-semibold text-gray-900">{t.label}</div>
                      <div className="text-gray-500 text-sm">{t.desc}</div>
                      {tipoAtencion === t.value && (
                        <div className="mt-2 text-xs text-blue-700 bg-blue-50 rounded-lg p-2">
                          {t.detalle}
                        </div>
                      )}
                    </div>
                    {tipoAtencion === t.value && (
                      <div className="w-5 h-5 rounded-full bg-blue-600 flex items-center justify-center shrink-0">
                        <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>

            {tipoAtencion === "CITA_PROGRAMADA" && (
              <div className="mb-4 p-4 bg-blue-50 border border-blue-200 rounded-xl">
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  Número de cita <span className="text-gray-400 font-normal">(opcional)</span>
                </label>
                <input
                  value={numeroCita}
                  onChange={(e) => setNumeroCita(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400"
                  placeholder="Ej: 20240101-001"
                />
              </div>
            )}

            {tipoAtencion === "IR_ADMISIONES" && (
              <div className="mb-4 p-4 bg-gray-50 border border-gray-200 rounded-xl">
                <label className="block text-sm font-semibold text-gray-700 mb-2">Motivo de la visita</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { v: "Consulta sin cita", label: "Consulta sin cita" },
                    { v: "Agendar cita", label: "Agendar cita" },
                    { v: "Trámite administrativo", label: "Trámite" },
                    { v: "Información / Otro", label: "Información" },
                  ].map((op) => (
                    <button
                      key={op.v}
                      onClick={() => setTipoServicio(op.v)}
                      className={`text-sm py-2 px-3 rounded-lg border transition text-left ${
                        tipoServicio === op.v
                          ? "border-blue-500 bg-blue-50 text-blue-700 font-semibold"
                          : "border-gray-300 text-gray-600 hover:border-blue-300"
                      }`}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-5 p-4 bg-amber-50 border border-amber-200 rounded-xl">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={esPrioritario}
                  onChange={(e) => {
                    setEsPrioritario(e.target.checked);
                    if (!e.target.checked) setTipoPrioridad("");
                  }}
                  className="mt-1 w-5 h-5 accent-amber-500"
                />
                <div>
                  <div className="font-semibold text-amber-800">Soy paciente con atención preferencial</div>
                  <div className="text-amber-700 text-sm">Adulto mayor (+60), gestante / materna, discapacidad</div>
                </div>
              </label>
              {esPrioritario && (
                <select
                  value={tipoPrioridad}
                  onChange={(e) => setTipoPrioridad(e.target.value)}
                  className="w-full border border-amber-300 rounded-lg px-3 py-2 mt-3 bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  <option value="">Seleccione el tipo de prioridad...</option>
                  <option value="ADULTO_MAYOR">Adulto mayor (+60 años)</option>
                  <option value="MATERNA">Gestante / Materna</option>
                  <option value="DISCAPACIDAD">Persona con discapacidad</option>
                </select>
              )}
            </div>

            <button
              onClick={() => tipoAtencion && setPaso("datos")}
              disabled={!tipoAtencion}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-4 rounded-xl text-base disabled:opacity-40 transition"
            >
              Continuar →
            </button>
          </div>
        )}

        {/* Paso 2: Datos personales */}
        {paso === "datos" && (
          <div className="p-6">
            <button
              onClick={() => setPaso("tipo")}
              className="text-sm text-blue-600 hover:text-blue-800 mb-4 flex items-center gap-1 transition"
            >
              ← Volver
            </button>

            <div className="flex items-center gap-2 mb-1">
              <span className="text-lg">
                {tipoAtencion === "CITA_PROGRAMADA" ? "📅" : "🗣️"}
              </span>
              <h2 className="text-base font-bold text-gray-900">
                {tipoAtencion === "CITA_PROGRAMADA" ? "Cita programada" : "Cola de admisiones"}
              </h2>
            </div>
            <p className="text-gray-500 text-sm mb-4 ml-8">Complete sus datos personales</p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Tipo de documento *</label>
                <select
                  value={form.tipo_documento}
                  onChange={(e) => setForm({ ...form, tipo_documento: e.target.value })}
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-base bg-white focus:outline-none focus:ring-2 focus:ring-blue-400"
                >
                  {TIPOS_DOC.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Número de documento *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.numero_documento}
                  onChange={(e) => setForm({ ...form, numero_documento: e.target.value.replace(/\s/g, "") })}
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue-400"
                  placeholder="Ej: 12345678"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Nombre completo *</label>
                <input
                  type="text"
                  value={form.nombre_completo}
                  onChange={(e) => setForm({ ...form, nombre_completo: e.target.value })}
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue-400"
                  placeholder="Nombres y apellidos"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Fecha de nacimiento *</label>
                <input
                  type="date"
                  value={form.fecha_nacimiento}
                  onChange={(e) => setForm({ ...form, fecha_nacimiento: e.target.value })}
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue-400"
                  max={new Date().toISOString().split("T")[0]}
                />
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-gray-100">
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Información adicional <span className="text-gray-400 font-normal">(opcional)</span>
              </label>
              <textarea
                value={form.informacion_adicional}
                onChange={(e) => setForm({ ...form, informacion_adicional: e.target.value })}
                className="w-full border border-gray-300 rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
                rows={2}
                maxLength={500}
                placeholder="Motivo de visita, síntomas, alergias, medicamentos..."
              />
            </div>

            <div className="mt-4 bg-gray-50 rounded-xl p-4 border border-gray-200">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.consentimiento}
                  onChange={(e) => setForm({ ...form, consentimiento: e.target.checked })}
                  className="mt-1 w-5 h-5 accent-blue-600"
                />
                <p className="text-gray-600 text-sm leading-relaxed">
                  Autorizo el tratamiento de mis datos personales conforme a la Ley 1581 de 2012, con la finalidad exclusiva de gestionar mi atención en esta sede.
                </p>
              </label>
            </div>

            {error && (
              <div className="mt-4 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
                {error}
              </div>
            )}

            <button
              onClick={crearTurno}
              disabled={
                loading ||
                !form.consentimiento ||
                !form.numero_documento ||
                !form.nombre_completo ||
                !form.fecha_nacimiento
              }
              className="w-full mt-5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-4 rounded-xl text-base disabled:opacity-40 transition"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                  </svg>
                  Registrando turno...
                </span>
              ) : (
                "Obtener mi turno"
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
