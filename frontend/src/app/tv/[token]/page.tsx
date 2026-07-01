"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import { io } from "socket.io-client";

interface LlamadoTV {
  codigo_turno: string;
  destino: string;
  nombre_parcial?: string;
  timestamp: Date;
}

const DURACION_LLAMADO_MS = 6000; // Cada turno se muestra 6 segundos

interface TurnoActivo {
  codigo_turno: string;
  nombre_paciente: string;
  lugar: string; // módulo o consultorio
}

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:3001";
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export default function TVPage() {
  const params = useParams();
  const token = params.token as string;

  const [sedeNombre, setSedeNombre] = useState("Famisanar");
  const [sedeId, setSedeId] = useState<string | null>(null);
  const [llamadoActual, setLlamadoActual] = useState<LlamadoTV | null>(null);
  // Cola FIFO de llamados pendientes — usamos ref para no provocar re-renders en cada push
  const colaLlamadosRef = useRef<LlamadoTV[]>([]);
  const mostrandoRef = useRef(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Un único AudioContext reutilizable (crear uno por llamado agota el límite del navegador y el sonido deja de oírse)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [enAdmisiones, setEnAdmisiones] = useState<TurnoActivo[]>([]);
  const [enConsulta, setEnConsulta] = useState<TurnoActivo[]>([]);
  const [historial, setHistorial] = useState<LlamadoTV[]>([]);
  const [conexionOk, setConexionOk] = useState(false);
  const [tokenValido, setTokenValido] = useState<boolean | null>(null);
  const [hora, setHora] = useState(new Date());

  // Reloj
  useEffect(() => {
    const t = setInterval(() => setHora(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Cola rotativa: procesarCola como ref para evitar problemas de closure circular
  const procesarColaRef = useRef<() => void>(null as any);
  procesarColaRef.current = () => {
    if (mostrandoRef.current) return;
    if (colaLlamadosRef.current.length === 0) return;
    mostrandoRef.current = true;
    const siguiente = colaLlamadosRef.current.shift()!;
    setLlamadoActual(siguiente);
    reproducirSonido();
    timeoutRef.current = setTimeout(() => {
      setLlamadoActual(null);
      mostrandoRef.current = false;
      procesarColaRef.current(); // siguiente en cola
    }, DURACION_LLAMADO_MS);
  };

  const encolarLlamado = useCallback((llamado: LlamadoTV) => {
    colaLlamadosRef.current.push(llamado);
    procesarColaRef.current();
  }, []);

  // Cargar estado actual desde la API (recupera estado tras refresco)
  const cargarEstadoActual = useCallback(async (encolarBanner = false) => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/tv/${token}/estado-actual`);
      if (!res.ok) return;
      const json = await res.json();
      const data = json?.data;
      if (!data) return;

      // El banner de llamado solo se recupera al cargar/refrescar la página.
      // En tiempo real lo manejan los eventos tv:llamado; así evitamos repetir
      // un llamado viejo en cada actualización de estado.
      if (encolarBanner && data.llamado_actual) {
        const age = Date.now() - new Date(data.llamado_actual.timestamp).getTime();
        if (age < 20000) {
          encolarLlamado({
            codigo_turno: data.llamado_actual.codigo_turno,
            destino: data.llamado_actual.destino,
            nombre_parcial: data.llamado_actual.nombre_paciente,
            timestamp: new Date(data.llamado_actual.timestamp),
          });
        }
      }

      if (data.en_admisiones) {
        setEnAdmisiones(data.en_admisiones.map((t: any) => ({
          codigo_turno: t.codigo_turno,
          nombre_paciente: t.nombre_paciente,
          lugar: t.modulo,
        })));
      }

      if (data.en_consulta) {
        setEnConsulta(data.en_consulta.map((t: any) => ({
          codigo_turno: t.codigo_turno,
          nombre_paciente: t.nombre_paciente,
          lugar: t.consultorio,
        })));
      }

      if (data.historial) {
        setHistorial(data.historial.map((t: any) => ({
          codigo_turno: t.codigo_turno,
          destino: t.destino,
          nombre_parcial: t.nombre_paciente,
          timestamp: new Date(t.completado_en),
        })));
      }
    } catch { /* silencioso */ }
  }, [token, encolarLlamado]);

  useEffect(() => {
    if (!token) return;
    let socket: ReturnType<typeof io> | null = null;

    async function init() {
      try {
        const res = await fetch(`${API_URL}/api/tv/${token}`);
        if (!res.ok) { setTokenValido(false); return; }
        const json = await res.json();
        const sid = json?.data?.sede?.id;
        setSedeNombre(json?.data?.sede?.nombre || "Famisanar");
        setSedeId(sid);
        setTokenValido(true);

        // Cargar estado persistente antes de conectar WS (recuperar banner)
        await cargarEstadoActual(true);

        socket = io(WS_URL, {
          transports: ["websocket", "polling"],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 2000,
        });

        socket.on("connect", () => {
          setConexionOk(true);
          socket!.emit("join:sede", sid);
          if (sid) socket!.emit("tv:conectar", { token, sede_id: sid });
          // Al reconectar, recargar estado desde BD (recuperar banner reciente)
          cargarEstadoActual(true);
        });

        socket.on("disconnect", () => setConexionOk(false));

        // Nuevo turno llamado → encolar para mostrar de forma secuencial
        socket.on("tv:llamado", (evento: any) => {
          encolarLlamado({
            codigo_turno: evento.data?.codigo_turno ?? evento.codigo_turno,
            destino: evento.data?.destino ?? evento.destino,
            nombre_parcial: evento.data?.nombre_paciente ?? "",
            timestamp: new Date(),
          });
        });

        // Turno en atención en admisiones o consultorio
        socket.on("tv:en_atencion", (evento: any) => {
          const d = evento.data;
          if (!d?.codigo_turno) return;
          // Recargar solo paneles laterales (sin re-encolar el banner)
          cargarEstadoActual(false);
        });

        // Turno finalizado
        socket.on("tv:libre", (evento: any) => {
          const codigo = evento.data?.codigo_turno;
          if (!codigo) return;
          // Mover de en_consulta/en_admisiones a historial
          setEnAdmisiones((prev) => prev.filter((x) => x.codigo_turno !== codigo));
          setEnConsulta((prev) => {
            const item = prev.find((x) => x.codigo_turno === codigo);
            if (item) {
              setHistorial((h) => [{
                codigo_turno: item.codigo_turno,
                destino: item.lugar,
                nombre_parcial: item.nombre_paciente,
                timestamp: new Date(),
              }, ...h.slice(0, 9)]);
            }
            return prev.filter((x) => x.codigo_turno !== codigo);
          });
        });

        // Cualquier cambio de estado recarga los paneles
        socket.on("turno:estado_cambio", () => cargarEstadoActual(false));
        socket.on("turno:nuevo", () => { /* no necesitamos hacer nada en TV */ });

        socket.on("tv:desconectar", () => setTokenValido(false));
      } catch {
        setTokenValido(false);
      }
    }

    init();
    return () => {
      socket?.disconnect();
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [token, cargarEstadoActual, encolarLlamado]);

  function reproducirSonido() {
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      const tocar = () => {
        [523, 659, 784].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.frequency.value = freq;
          osc.type = "sine";
          gain.gain.setValueAtTime(0.4, ctx.currentTime + i * 0.15);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.15 + 0.3);
          osc.start(ctx.currentTime + i * 0.15);
          osc.stop(ctx.currentTime + i * 0.15 + 0.35);
        });
      };
      // Los navegadores modernos suspenden AudioContext hasta que haya interacción
      if (ctx.state === "suspended") {
        ctx.resume().then(tocar).catch(() => {});
      } else {
        tocar();
      }
    } catch { /* sin audio */ }
  }

  const horaStr = hora.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  const fechaStr = hora.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const hayActivos = enAdmisiones.length > 0 || enConsulta.length > 0;

  if (tokenValido === false) {
    return (
      <div className="w-screen h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-6xl mb-6">⚠️</p>
          <p className="text-3xl font-bold text-gray-800 mb-3">Sesión no válida</p>
          <p className="text-gray-500 text-lg">Este enlace de pantalla TV no es válido o fue desactivado.</p>
          <p className="text-gray-400 text-sm mt-4">Solicite un nuevo enlace al coordinador de sede.</p>
        </div>
      </div>
    );
  }

  if (tokenValido === null) {
    return (
      <div className="w-screen h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-14 h-14 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-6" />
          <p className="text-2xl font-semibold text-gray-600">Conectando pantalla TV...</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-screen h-screen bg-gray-50 text-gray-900 flex flex-col overflow-hidden select-none"
      style={{ fontFamily: "'Arial', sans-serif" }}
    >
      {/* ── Header ── */}
      <div className="bg-white shadow-md px-8 py-4 flex items-center justify-between border-b-4 border-blue-600 shrink-0">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-blue-600 rounded-2xl flex items-center justify-center text-white text-xl font-black shadow-lg">
            FD
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl xl:text-4xl font-black text-gray-900 tracking-tight">{sedeNombre}</h1>
            <p className="text-blue-600 text-xs sm:text-sm xl:text-lg font-semibold">Sistema de Turnos — Fila Digital</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-2xl sm:text-4xl xl:text-6xl font-black font-mono tabular-nums text-blue-700">{horaStr}</p>
          <p className="text-[10px] sm:text-xs xl:text-base text-gray-500 mt-0.5 capitalize">{fechaStr}</p>
        </div>
      </div>

      {/* Conexión perdida */}
      {!conexionOk && (
        <div className="bg-red-600 text-white text-center py-2 text-base font-bold animate-pulse shrink-0">
          ⚠️ Conexión perdida — Reconectando...
        </div>
      )}

      {/* ── Cuerpo: contenido principal + panel lateral ── */}
      <div className="flex-1 flex overflow-hidden">

        {/* ── Zona principal (llamado + historial) ── */}
        <div className="flex-1 flex flex-col items-center justify-center px-8 py-6 gap-6 overflow-hidden">

          {/* Banner de llamado activo */}
          {llamadoActual ? (
            <div className="w-full max-w-3xl xl:max-w-5xl">
              <div className="bg-blue-600 rounded-3xl p-1 shadow-2xl animate-pulse">
                <div className="bg-white rounded-2xl px-4 sm:px-8 py-5 sm:py-6 text-center">
                  <p className="text-blue-600 text-base sm:text-xl xl:text-3xl font-bold mb-3 sm:mb-4 tracking-widest uppercase">
                    📢 LLAMANDO AHORA
                  </p>
                  <div className="bg-blue-50 rounded-2xl py-4 sm:py-6 px-4 sm:px-6 mb-4 sm:mb-5 border-2 border-blue-200">
                    <p className="text-gray-900 text-6xl sm:text-8xl xl:text-9xl font-black font-mono tracking-wider break-all">
                      {llamadoActual.codigo_turno}
                    </p>
                    {llamadoActual.nombre_parcial && (
                      <p className="text-gray-500 text-lg sm:text-xl xl:text-3xl mt-2 font-semibold">{llamadoActual.nombre_parcial}</p>
                    )}
                  </div>
                  <p className="text-gray-600 text-lg sm:text-xl xl:text-3xl mb-1">Por favor diríjase a:</p>
                  <p className="text-blue-700 text-3xl sm:text-4xl xl:text-6xl font-black">{llamadoActual.destino}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center">
              <div className="w-28 h-28 rounded-full bg-blue-100 border-4 border-blue-300 flex items-center justify-center mx-auto mb-4">
                <p className="text-5xl">⏳</p>
              </div>
              <p className="text-2xl sm:text-3xl xl:text-5xl font-bold text-gray-700">Esperando turno...</p>
              <p className="text-gray-400 text-base sm:text-lg xl:text-2xl mt-2">Esté atento a esta pantalla cuando sea llamado</p>
            </div>
          )}

          {/* Historial de turnos atendidos */}
          {historial.length > 0 && (
            <div className="w-full max-w-3xl">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2 text-center">
                Turnos recientes
              </p>
              <div className="flex gap-3 overflow-x-auto justify-center flex-wrap">
                {historial.slice(0, 8).map((item, idx) => (
                  <div
                    key={idx}
                    className="shrink-0 bg-gray-100 border border-gray-200 rounded-xl px-4 py-3 text-center min-w-[90px]"
                  >
                    <p className="text-gray-500 text-xs mb-1">Turno</p>
                    <p className="text-gray-700 text-xl font-black font-mono">{item.codigo_turno}</p>
                    <p className="text-gray-400 text-xs mt-1">
                      {new Date(item.timestamp).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── Panel lateral: turnos activos ── */}
        {hayActivos && (
          <div className="hidden sm:flex w-52 lg:w-64 xl:w-80 bg-white border-l border-gray-200 flex-col overflow-hidden shrink-0">
            <div className="bg-gray-800 text-white px-4 py-3 text-center">
              <p className="text-xs xl:text-sm font-bold uppercase tracking-widest">En atención ahora</p>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {/* EN ADMISIONES */}
              {enAdmisiones.map((t, idx) => (
                <div key={`adm-${idx}`} className="bg-purple-50 border-2 border-purple-400 rounded-xl p-3 text-center">
                  <p className="text-purple-700 text-2xl font-black font-mono">{t.codigo_turno}</p>
                  <p className="text-purple-600 text-xs font-semibold mt-0.5">{t.nombre_paciente}</p>
                  <div className="mt-1 bg-purple-200 text-purple-800 rounded-lg px-2 py-0.5 text-xs font-bold">
                    {t.lugar}
                  </div>
                </div>
              ))}

              {/* EN CONSULTA */}
              {enConsulta.map((t, idx) => (
                <div key={`con-${idx}`} className="bg-green-50 border-2 border-green-400 rounded-xl p-3 text-center">
                  <p className="text-green-700 text-2xl font-black font-mono">{t.codigo_turno}</p>
                  <p className="text-green-600 text-xs font-semibold mt-0.5">{t.nombre_paciente}</p>
                  <div className="mt-1 bg-green-200 text-green-800 rounded-lg px-2 py-0.5 text-xs font-bold">
                    {t.lugar}
                  </div>
                </div>
              ))}
            </div>

            {/* Leyenda */}
            <div className="p-3 border-t border-gray-100 space-y-1">
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <span className="w-3 h-3 rounded-full bg-purple-400 shrink-0" />
                En admisiones
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <span className="w-3 h-3 rounded-full bg-green-400 shrink-0" />
                En consultorio
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Pie ── */}
      <div className="bg-white text-center py-2 text-gray-400 text-xs border-t border-gray-100 shrink-0">
        Permanezca en la sala de espera · Fila Digital — Famisanar
      </div>
    </div>
  );
}
