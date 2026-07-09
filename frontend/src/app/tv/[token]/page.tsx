"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import { io } from "socket.io-client";

interface LlamadoTV {
  codigo_turno: string;
  destino: string;
  nombre?: string;
  timestamp: Date;
}

interface TurnoActivo {
  codigo_turno: string;
  nombre_paciente: string;
  lugar: string; // módulo o consultorio
}

interface VideoAnuncio {
  id: string;
  titulo: string;
  url: string;
  mime: string;
}

// Un llamado se resalta (pulso) durante este tiempo tras ser llamado/re-llamado
const RESALTADO_MS = 12000;
// Volumen del video de anuncios (0 a 1)
const VOLUMEN_ANUNCIOS = 0.45;
// Al llamar un turno, el anuncio se silencia este tiempo para que el tono
// y el llamado se escuchen con claridad (sin mezclarse con el video)
const SILENCIO_ANUNCIO_MS = 4500;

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
  // Videos de anuncios: se reproducen en bucle en la mini-pantalla
  const [videosTV, setVideosTV] = useState<VideoAnuncio[]>([]);
  const [videoIdx, setVideoIdx] = useState(0);
  // Anti-eco: si la MISMA pantalla TV queda abierta en varias pestañas del
  // mismo navegador, solo la primera reproduce audio (tono y video); las
  // demás se silencian solas para que no se escuche doble.
  const [esAudioPrincipal, setEsAudioPrincipal] = useState(true);
  const esAudioPrincipalRef = useRef(true);
  // Área disponible para la cuadrícula de llamados: se mide en píxeles para
  // calcular columnas/filas/tamaños de letra de modo que TODOS los turnos
  // quepan SIEMPRE en pantalla (la TV es fija: nunca debe aparecer scroll)
  const [areaNodo, setAreaNodo] = useState<HTMLDivElement | null>(null);
  const [areaDim, setAreaDim] = useState({ w: 0, h: 0 });

  useEffect(() => {
    if (!token || typeof BroadcastChannel === "undefined") return;
    const canal = new BroadcastChannel(`fila-tv-audio-${token}`);
    const miId = Math.random().toString(36).slice(2);
    const fijarPrincipal = (valor: boolean) => {
      esAudioPrincipalRef.current = valor;
      setEsAudioPrincipal(valor);
    };
    canal.onmessage = (e) => {
      const msg = e.data || {};
      if (msg.tipo === "claim" && msg.id !== miId && esAudioPrincipalRef.current) {
        // Ya soy la pestaña con audio: la nueva debe silenciarse
        canal.postMessage({ tipo: "ocupado", para: msg.id });
      } else if (msg.tipo === "ocupado" && msg.para === miId) {
        fijarPrincipal(false);
      } else if (msg.tipo === "libre" && !esAudioPrincipalRef.current) {
        // La pestaña principal se cerró: retomar el audio (con un pequeño
        // retraso aleatorio para que solo una secundaria lo reclame)
        setTimeout(() => {
          if (!esAudioPrincipalRef.current) {
            fijarPrincipal(true);
            canal.postMessage({ tipo: "claim", id: miId });
          }
        }, Math.random() * 250);
      }
    };
    canal.postMessage({ tipo: "claim", id: miId });
    const alCerrar = () => {
      if (esAudioPrincipalRef.current) canal.postMessage({ tipo: "libre" });
    };
    window.addEventListener("beforeunload", alCerrar);
    return () => {
      alCerrar();
      window.removeEventListener("beforeunload", alCerrar);
      canal.close();
    };
  }, [token]);

  useEffect(() => {
    if (!areaNodo) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setAreaDim({ w: r.width, h: r.height });
    });
    ro.observe(areaNodo);
    return () => ro.disconnect();
  }, [areaNodo]);
  // Silencio temporal del anuncio mientras suena el llamado de un turno
  const [videoSilenciado, setVideoSilenciado] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const silencioTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
          nombre: t.nombre_paciente,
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

  // Lista de reproducción de anuncios (se recarga cuando el coordinador
  // sube o elimina videos)
  const cargarVideosTV = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/videos/tv/${token}`);
      if (!res.ok) return;
      const json = await res.json();
      const lista: VideoAnuncio[] = json?.data || [];
      setVideosTV(lista);
      setVideoIdx((i) => (lista.length > 0 ? i % lista.length : 0));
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
        cargarVideosTV();

        socket = io(WS_URL, {
          transports: ["websocket", "polling"],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 2000,
        });

        socket.on("connect", () => {
          setConexionOk(true);
          // tv:conectar valida el token en el servidor y une el socket a las
          // salas tv:{sede} y sede:{sede} (join:sede requiere usuario autenticado)
          if (sid) socket!.emit("tv:conectar", { token, sede_id: sid });
          // Al reconectar, recargar estado desde BD
          cargarEstadoActual();
          cargarVideosTV();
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

        // El coordinador subió/eliminó videos de anuncios
        socket.on("tv:videos_actualizados", () => cargarVideosTV());

        socket.on("tv:desconectar", () => setTokenValido(false));
      } catch {
        setTokenValido(false);
      }
    }

    init();
    return () => {
      socket?.disconnect();
    };
  }, [token, cargarEstadoActual, cargarVideosTV]);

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

  // Silencia el video de anuncios mientras suena el tono del llamado; si se
  // encadenan varios llamados, el silencio se extiende desde el último.
  function silenciarAnuncioTemporalmente() {
    setVideoSilenciado(true);
    if (silencioTimeoutRef.current) clearTimeout(silencioTimeoutRef.current);
    silencioTimeoutRef.current = setTimeout(() => setVideoSilenciado(false), SILENCIO_ANUNCIO_MS);
  }

  function reproducirSonido() {
    // Pestaña secundaria (misma TV abierta dos veces): sin audio, sin eco
    if (!esAudioPrincipalRef.current) return;
    const ctx = obtenerAudioCtx();
    if (!ctx) return;
    try {
      const tocar = () => {
        setAudioBloqueado(false);
        silenciarAnuncioTemporalmente();
        const ahora = ctx.currentTime;
        // Campana de llamado estilo aeropuerto: dos campanadas dobles
        // (Si5→Sol5, repetido). Cada nota lleva su octava como armónico para
        // un timbre más rico y potente que se destaque en la sala de espera.
        const notas = [
          { f: 988, t: 0 },
          { f: 784, t: 0.35 },
          { f: 988, t: 0.95 },
          { f: 784, t: 1.3 },
        ];
        for (const n of notas) {
          [
            { mult: 1, tipo: "triangle" as OscillatorType, vol: 0.85 },
            { mult: 2, tipo: "sine" as OscillatorType, vol: 0.3 },
          ].forEach((capa) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.type = capa.tipo;
            osc.frequency.value = n.f * capa.mult;
            gain.gain.setValueAtTime(0.0001, ahora + n.t);
            gain.gain.exponentialRampToValueAtTime(capa.vol, ahora + n.t + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, ahora + n.t + 0.65);
            osc.start(ahora + n.t);
            osc.stop(ahora + n.t + 0.7);
          });
        }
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

  // Aplicar volumen y silencio al video de anuncios. El video SIEMPRE monta
  // muteado (requisito de autoplay del navegador) y aquí se desmutea de forma
  // imperativa: suena a volumen moderado cuando el audio está desbloqueado y
  // se silencia mientras suena el llamado de un turno.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = VOLUMEN_ANUNCIOS;
    v.muted = audioBloqueado || videoSilenciado || !esAudioPrincipal;
    // Si el navegador pausó/bloqueó la reproducción, reintentarla
    if (v.paused) v.play().catch(() => { v.muted = true; });
  }, [audioBloqueado, videoSilenciado, videoIdx, videosTV, esAudioPrincipal, llamados.length]);

  // Limpiar el timeout de silencio al desmontar
  useEffect(() => {
    return () => {
      if (silencioTimeoutRef.current) clearTimeout(silencioTimeoutRef.current);
    };
  }, []);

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

  // ── Cuadrícula ajustada a pantalla (sin scroll) ──
  // Se prueba cada cantidad de columnas posible y se elige la que da las
  // tarjetas más grandes para el área medida; los tamaños de letra se
  // calculan en píxeles a partir del tamaño de cada celda.
  // El video de anuncios ocupa UNA celda más de la misma cuadrícula (nunca
  // se superpone a los turnos); sin turnos, se muestra grande y centrado.
  const n = llamados.length;
  const hayVideo = videosTV.length > 0;
  const videoActual = hayVideo ? videosTV[videoIdx % videosTV.length] : null;
  const totalCeldas = n + (hayVideo && n > 0 ? 1 : 0);
  const GAP = 14;
  let cols = 1;
  let rows = Math.max(1, totalCeldas);
  let cellW = areaDim.w;
  let cellH = totalCeldas > 0 ? areaDim.h / totalCeldas : areaDim.h;
  if (totalCeldas > 0 && areaDim.w > 0 && areaDim.h > 0) {
    let mejorScore = 0;
    for (let c = 1; c <= totalCeldas; c++) {
      const r = Math.ceil(totalCeldas / c);
      const cw = (areaDim.w - GAP * (c - 1)) / c;
      const ch = (areaDim.h - GAP * (r - 1)) / r;
      if (cw <= 0 || ch <= 0) continue;
      // El tamaño del código de turno es lo que más importa que se vea grande
      const score = Math.min(ch * 0.32, cw * 0.115);
      if (score > mejorScore) {
        mejorScore = score;
        cols = c; rows = r; cellW = cw; cellH = ch;
      }
    }
  }

  // Elemento de video reutilizado por la celda de la cuadrícula y por la
  // vista sin turnos (solo se monta UNA instancia a la vez)
  const elementoVideo = videoActual ? (
    <video
      key={videoActual.id}
      ref={videoRef}
      src={`${API_URL}${videoActual.url}`}
      autoPlay
      muted
      playsInline
      loop={videosTV.length === 1}
      onEnded={() => setVideoIdx((i) => (i + 1) % videosTV.length)}
      onError={() => setVideoIdx((i) => (i + 1) % videosTV.length)}
      className="w-full h-full object-cover bg-black"
    />
  ) : null;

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
        <div className="flex items-center gap-4 xl:gap-6">
          {/* Logo completo de la clínica (el mismo del inicio de sesión) */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Clínica Piedecuesta" className="h-14 sm:h-16 xl:h-24 w-auto" />
          <div className="border-l-2 border-gray-200 pl-4 xl:pl-6">
            {/* El nombre de la sede solo se repite si es distinto al del logo */}
            {sedeNombre && sedeNombre !== "Clínica Piedecuesta" && (
              <h1 className="text-lg sm:text-xl xl:text-3xl font-black text-gray-900 tracking-tight">{sedeNombre}</h1>
            )}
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

      {/* Audio bloqueado por el navegador: se activa con un toque/clic.
          (Con el lanzador kiosko el audio viene habilitado y esto no aparece) */}
      {audioBloqueado && esAudioPrincipal && (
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
              {/* El área se mide con ResizeObserver y la cuadrícula llena el
                  100% con filas/columnas fijas: nunca aparece scroll en la TV */}
              <div ref={setAreaNodo} className="w-full flex-1 min-h-0 overflow-hidden">
                <div
                  className="grid w-full h-full"
                  style={{
                    gridTemplateColumns: `repeat(${cols}, 1fr)`,
                    gridTemplateRows: `repeat(${rows}, 1fr)`,
                    gap: GAP,
                  }}
                >
                  {llamados.map((l) => {
                    // Tamaños en px según la celda: el código manda, el nombre
                    // completo se ajusta (hasta 2 líneas) y el destino resalta
                    const codigoFs = Math.max(16, Math.min(cellH * 0.26, (cellW * 0.82) / (Math.max(l.codigo_turno.length, 4) * 0.62)));
                    const nombreFs = l.nombre
                      ? Math.max(11, Math.min(cellH * 0.1, (cellW * 1.6) / Math.max(l.nombre.length, 10), codigoFs * 0.5))
                      : 0;
                    const destinoFs = Math.max(12, Math.min(cellH * 0.13, (cellW * 0.82) / (Math.max(l.destino.length, 6) * 0.58)));
                    return (
                      <div
                        key={l.codigo_turno}
                        className={`bg-blue-600 rounded-3xl p-1 shadow-xl overflow-hidden ${esReciente(l) ? "animate-pulse ring-4 ring-blue-300" : ""}`}
                      >
                        <div
                          className="bg-white rounded-[1.35rem] w-full h-full flex flex-col items-center justify-center text-center overflow-hidden"
                          style={{ padding: Math.max(6, cellH * 0.04) }}
                        >
                          <div
                            className="bg-blue-50 border-2 border-blue-200 rounded-2xl w-full flex-1 min-h-0 flex flex-col items-center justify-center overflow-hidden"
                            style={{ padding: Math.max(4, cellH * 0.03) }}
                          >
                            <p className="text-gray-900 font-black font-mono tracking-wider leading-none" style={{ fontSize: codigoFs }}>
                              {l.codigo_turno}
                            </p>
                            {l.nombre && (
                              <p
                                className="text-gray-600 font-semibold break-words w-full"
                                style={{ fontSize: nombreFs, lineHeight: 1.15, marginTop: Math.max(3, cellH * 0.02) }}
                              >
                                {l.nombre}
                              </p>
                            )}
                          </div>
                          <p
                            className="text-blue-700 font-black leading-none"
                            style={{ fontSize: destinoFs, marginTop: Math.max(4, cellH * 0.03) }}
                          >
                            {l.destino}
                          </p>
                        </div>
                      </div>
                    );
                  })}

                  {/* El video de anuncios ocupa una celda más de la cuadrícula */}
                  {hayVideo && videoActual && (
                    <div className="bg-gray-800 rounded-3xl p-1 shadow-xl overflow-hidden">
                      <div className="bg-black rounded-[1.35rem] w-full h-full flex flex-col overflow-hidden">
                        <div className="w-full flex-1 min-h-0">{elementoVideo}</div>
                        <p
                          className="bg-black text-white/90 text-center truncate shrink-0 px-2"
                          style={{ fontSize: Math.max(10, Math.min(16, cellH * 0.055)), padding: "3px 8px" }}
                        >
                          📽️ {videoActual.titulo}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : hayVideo && videoActual ? (
            /* Sin turnos: el video de anuncios se ve grande y centrado */
            <div className="w-full h-full flex flex-col items-center justify-center min-h-0 gap-4">
              <div className="flex-1 min-h-0 w-full flex items-center justify-center">
                <div
                  className="rounded-3xl overflow-hidden shadow-2xl border-2 border-gray-300 bg-black max-w-full"
                  style={{ height: "min(100%, 62vh)", aspectRatio: "16 / 9" }}
                >
                  {elementoVideo}
                </div>
              </div>
              <div className="text-center shrink-0">
                <p className="text-xl sm:text-2xl xl:text-4xl font-bold text-gray-700">⏳ Esperando turno...</p>
                <p className="text-gray-400 text-sm sm:text-base xl:text-xl mt-1">Esté atento a esta pantalla cuando sea llamado</p>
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
