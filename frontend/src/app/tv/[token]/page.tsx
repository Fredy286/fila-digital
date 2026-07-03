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

interface TurnoActivo {
  codigo_turno: string;
  nombre_paciente: string;
  lugar: string; // módulo o consultorio
}

// Un llamado se resalta (pulso) durante este tiempo tras ser llamado/re-llamado
const RESALTADO_MS = 12000;

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:3001";
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export default function TVPage() {
  const params = useParams();
  const token = params.token as string;

  const [sedeNombre, setSedeNombre] = useState("Clínica Piedecuesta");
  const [sedeId, setSedeId] = useState<string | null>(null);
  // Todos los turnos llamados permanecen en pantalla hasta que el trabajador
  // (admisiones o consultorio) registre que el paciente se presentó.
  const [llamados, setLlamados] = useState<LlamadoTV[]>([]);
  // Momento local del último llamado/re-llamado por código (para el resaltado)
  const llamadosRecientesRef = useRef<Record<string, number>>({});
  // Un único AudioContext reutilizable (crear uno por llamado agota el límite del navegador y el sonido deja de oírse)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [enAdmisiones, setEnAdmisiones] = useState<TurnoActivo[]>([]);
  const [enConsulta, setEnConsulta] = useState<TurnoActivo[]>([]);
  const [conexionOk, setConexionOk] = useState(false);
  const [tokenValido, setTokenValido] = useState<boolean | null>(null);
  const [hora, setHora] = useState(new Date());
  // El navegador bloquea el audio hasta el primer gesto del usuario (política
  // de autoplay). Mientras esté bloqueado mostramos un aviso en pantalla.
  const [audioBloqueado, setAudioBloqueado] = useState(false);

  // Reloj (además fuerza re-render cada segundo → el resaltado expira solo)
  useEffect(() => {
    const t = setInterval(() => setHora(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Cargar estado actual desde la API — única fuente de verdad de la pantalla.
  // Se invoca al cargar, al reconectar y ante cualquier evento de cambio.
  const cargarEstadoActual = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/tv/${token}/estado-actual`);
      if (!res.ok) return;
      const json = await res.json();
      const data = json?.data;
      if (!data) return;

      if (data.llamados) {
        setLlamados(data.llamados.map((t: any) => ({
          codigo_turno: t.codigo_turno,
          destino: t.destino,
          nombre_parcial: t.nombre_paciente,
          timestamp: new Date(t.timestamp),
        })));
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
    } catch { /* silencioso */ }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let socket: ReturnType<typeof io> | null = null;

    async function init() {
      try {
        const res = await fetch(`${API_URL}/api/tv/${token}`);
        if (!res.ok) { setTokenValido(false); return; }
        const json = await res.json();
        const sid = json?.data?.sede?.id;
        setSedeNombre(json?.data?.sede?.nombre || "Clínica Piedecuesta");
        setSedeId(sid);
        setTokenValido(true);

        // Cargar estado persistente antes de conectar WS
        await cargarEstadoActual();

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
          // Al reconectar, recargar estado desde BD
          cargarEstadoActual();
        });

        socket.on("disconnect", () => setConexionOk(false));

        // Nuevo llamado (o re-llamado) → sonido + resaltado + recargar lista
        socket.on("tv:llamado", (evento: any) => {
          const codigo = evento.data?.codigo_turno ?? evento.codigo_turno;
          if (codigo) llamadosRecientesRef.current[codigo] = Date.now();
          reproducirSonido();
          cargarEstadoActual();
        });

        // Paciente se presentó / turno finalizado / cualquier cambio de estado
        // → recargar desde el servidor (el llamado sale solo de la pantalla)
        socket.on("tv:en_atencion", () => cargarEstadoActual());
        socket.on("tv:libre", () => cargarEstadoActual());
        socket.on("turno:estado_cambio", () => cargarEstadoActual());
        socket.on("turno:nuevo", () => { /* no necesitamos hacer nada en TV */ });

        socket.on("tv:desconectar", () => setTokenValido(false));
      } catch {
        setTokenValido(false);
      }
    }

    init();
    return () => {
      socket?.disconnect();
    };
  }, [token, cargarEstadoActual]);

  function obtenerAudioCtx(): AudioContext | null {
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }

  function reproducirSonido() {
    const ctx = obtenerAudioCtx();
    if (!ctx) return;
    try {
      const tocar = () => {
        setAudioBloqueado(false);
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
      // Los navegadores suspenden el AudioContext hasta que haya interacción:
      // si resume() falla, marcamos el bloqueo para avisar en pantalla.
      if (ctx.state === "suspended") {
        ctx.resume().then(tocar).catch(() => setAudioBloqueado(true));
        // resume() puede quedar pendiente indefinidamente sin gesto del usuario
        setTimeout(() => {
          if (audioCtxRef.current?.state === "suspended") setAudioBloqueado(true);
        }, 500);
      } else {
        tocar();
      }
    } catch { /* sin audio */ }
  }

  // Detectar el bloqueo de audio al cargar y desbloquear con el primer gesto
  // (clic/toque/tecla). Al desbloquear suena la campanita como confirmación.
  useEffect(() => {
    if (tokenValido !== true) return;
    const ctx = obtenerAudioCtx();
    if (!ctx) return;
    if (ctx.state !== "suspended") return;

    setAudioBloqueado(true);
    const desbloquear = () => {
      const c = obtenerAudioCtx();
      if (!c) return;
      c.resume()
        .then(() => {
          setAudioBloqueado(false);
          quitar();
          reproducirSonido();
        })
        .catch(() => {});
    };
    const quitar = () => {
      document.removeEventListener("pointerdown", desbloquear);
      document.removeEventListener("keydown", desbloquear);
    };
    document.addEventListener("pointerdown", desbloquear);
    document.addEventListener("keydown", desbloquear);
    return quitar;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenValido]);

  const horaStr = hora.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  const fechaStr = hora.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const hayActivos = enAdmisiones.length > 0 || enConsulta.length > 0;

  // Resaltar los llamados recientes (llamado nuevo o re-llamado)
  function esReciente(l: LlamadoTV): boolean {
    const ahora = hora.getTime();
    const local = llamadosRecientesRef.current[l.codigo_turno] || 0;
    return ahora - l.timestamp.getTime() < RESALTADO_MS || ahora - local < RESALTADO_MS;
  }

  // Tamaños que se adaptan a la cantidad de llamados en pantalla
  const n = llamados.length;
  const gridCls =
    n === 1 ? "grid-cols-1 max-w-3xl xl:max-w-5xl"
    : n === 2 ? "grid-cols-1 md:grid-cols-2 max-w-6xl"
    : n <= 4 ? "grid-cols-2 max-w-6xl"
    : n <= 8 ? "grid-cols-2 xl:grid-cols-3 max-w-7xl"
    : "grid-cols-3 xl:grid-cols-4 max-w-7xl";
  const codigoCls =
    n === 1 ? "text-6xl sm:text-8xl xl:text-9xl"
    : n === 2 ? "text-5xl sm:text-6xl xl:text-8xl"
    : n <= 4 ? "text-4xl sm:text-5xl xl:text-7xl"
    : n <= 8 ? "text-3xl sm:text-4xl xl:text-6xl"
    : "text-2xl sm:text-3xl xl:text-4xl";
  const destinoCls =
    n === 1 ? "text-3xl sm:text-4xl xl:text-6xl"
    : n === 2 ? "text-2xl sm:text-3xl xl:text-4xl"
    : n <= 4 ? "text-xl sm:text-2xl xl:text-3xl"
    : n <= 8 ? "text-lg sm:text-xl xl:text-2xl"
    : "text-base sm:text-lg xl:text-xl";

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

      {/* Audio bloqueado por el navegador: se activa con un toque/clic */}
      {audioBloqueado && (
        <div className="bg-amber-500 text-white text-center py-2 text-base font-bold shrink-0">
          🔇 Toque la pantalla una vez para activar el sonido de los llamados
        </div>
      )}

      {/* ── Cuerpo: llamados + panel lateral ── */}
      <div className="flex-1 flex overflow-hidden">

        {/* ── Zona principal: turnos llamados ── */}
        <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-8 py-4 sm:py-6 overflow-hidden">

          {llamados.length > 0 ? (
            <div className="w-full h-full flex flex-col items-center justify-center min-h-0">
              <p className="text-blue-600 text-base sm:text-xl xl:text-3xl font-bold mb-3 sm:mb-5 tracking-widest uppercase text-center shrink-0">
                📢 Turnos llamados — diríjase al lugar indicado
              </p>
              {/* m-auto en la cuadrícula (no items-center en el contenedor): centra
                  cuando cabe y alinea arriba cuando desborda, sin recortar filas */}
              <div className="w-full flex-1 min-h-0 overflow-y-auto flex">
                <div className={`grid gap-3 sm:gap-4 w-full m-auto ${gridCls}`}>
                  {llamados.map((l) => (
                    <div
                      key={l.codigo_turno}
                      className={`bg-blue-600 rounded-3xl p-1 shadow-xl ${esReciente(l) ? "animate-pulse ring-4 ring-blue-300" : ""}`}
                    >
                      <div className="bg-white rounded-[1.35rem] px-3 sm:px-5 py-3 sm:py-5 text-center h-full flex flex-col justify-center">
                        <div className="bg-blue-50 rounded-2xl py-2 sm:py-4 px-2 sm:px-4 mb-2 sm:mb-3 border-2 border-blue-200">
                          <p className={`text-gray-900 font-black font-mono tracking-wider break-all ${codigoCls}`}>
                            {l.codigo_turno}
                          </p>
                          {l.nombre_parcial && (
                            <p className="text-gray-500 text-sm sm:text-lg xl:text-2xl mt-1 font-semibold">{l.nombre_parcial}</p>
                          )}
                        </div>
                        <p className={`text-blue-700 font-black ${destinoCls}`}>{l.destino}</p>
                      </div>
                    </div>
                  ))}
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
        Permanezca en la sala de espera · Fila Digital — Clínica Piedecuesta
      </div>
    </div>
  );
}
