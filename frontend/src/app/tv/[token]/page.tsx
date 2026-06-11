// frontend/src/app/tv/[token]/page.tsx
// Pantalla TV pública - MVP funcional

"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { io } from "socket.io-client";

interface LlamadoActual {
  codigo_turno: string;
  destino: string;
  timestamp: Date;
}

export default function TVPage() {
  const params = useParams();
  const token = params.token as string;

  const [sedeNombre, setSedeNombre] = useState("Clínica Famisanar");
  const [llamadoActual, setLlamadoActual] = useState<LlamadoActual | null>(null);
  const [historial, setHistorial] = useState<LlamadoActual[]>([]);
  const [conexionOk, setConexionOk] = useState(false);
  const [hora, setHora] = useState(new Date());

  useEffect(() => {
    // Validar token y conectar
    async function validarToken() {
      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/tv/${token}`,
          {
            method: "GET",
          }
        );

        if (response.ok) {
          const data = await response.json();
          setSedeNombre(data.data.sede.nombre);
          setConexionOk(true);

          // Conectar WebSocket
          const socket = io(
            process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001",
            {
              auth: { token },
            }
          );

          socket.on("connect", () => {
            console.log("✅ Pantalla TV conectada");
            socket.emit("tv:conectar", { token, sede_id: data.data.sede.id });
          });

          socket.on("tv:llamado", (evento: any) => {
            setLlamadoActual({
              codigo_turno: evento.data.codigo_turno,
              destino: evento.data.destino,
              timestamp: new Date(evento.data.timestamp),
            });

            // Reproducir sonido
            reproducirSonido();

            // Agregar al historial
            setHistorial((prev) => [
              {
                codigo_turno: evento.data.codigo_turno,
                destino: evento.data.destino,
                timestamp: new Date(evento.data.timestamp),
              },
              ...prev.slice(0, 4),
            ]);

            // Mostrar por 15 segundos
            setTimeout(() => {
              setLlamadoActual(null);
            }, 15000);
          });

          socket.on("disconnect", () => {
            setConexionOk(false);
          });
        } else {
          setConexionOk(false);
        }
      } catch (error) {
        console.error("Error validando token", error);
        setConexionOk(false);
      }
    }

    validarToken();

    // Actualizar hora cada segundo
    const intervaloHora = setInterval(() => {
      setHora(new Date());
    }, 1000);

    return () => clearInterval(intervaloHora);
  }, [token]);

  function reproducirSonido() {
    try {
      const audio = new Audio(
        "data:audio/wav;base64,UklGRigGAABXQVZFZm10IBAAAAABAAEAQB8AAAB9AAACABAAZGF0YQIAAAAAAA=="
      );
      audio.play().catch(() => {});
    } catch {
      // Ignorar si el navegador no permite
    }
  }

  const horaFormato = `${hora.getHours().toString().padStart(2, "0")}:${hora
    .getMinutes()
    .toString()
    .padStart(2, "0")}:${hora.getSeconds().toString().padStart(2, "0")}`;

  const fechaFormato = hora.toLocaleDateString("es-CO", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div
      className="w-screen h-screen bg-gradient-to-b from-slate-900 via-blue-900 to-slate-900 text-white flex flex-col justify-between p-8 overflow-hidden"
      style={{ fontFamily: "Arial, sans-serif" }}
    >
      {/* Header */}
      <div className="text-center border-b-4 border-blue-400 pb-6">
        <div className="flex items-center justify-center mb-4">
          <span className="text-6xl mr-4">🏥</span>
          <div>
            <h1 className="text-5xl font-bold">{sedeNombre}</h1>
            <p className="text-xl text-blue-300 mt-2">Sistema de turnos</p>
          </div>
        </div>

        <div className="flex justify-between items-center text-2xl mt-4">
          <span>📅 {fechaFormato}</span>
          <span className="font-mono text-4xl">🕐 {horaFormato}</span>
        </div>

        {!conexionOk && (
          <div className="mt-4 bg-red-600 px-4 py-2 rounded-lg font-bold">
            ⚠️ Conexión perdida - Reconectando...
          </div>
        )}
      </div>

      {/* Llamado actual - GRANDE */}
      <div className="flex-1 flex items-center justify-center my-12">
        {llamadoActual ? (
          <div className="animate-pulse">
            <div className="bg-gradient-to-r from-yellow-400 to-red-500 rounded-3xl p-12 shadow-2xl border-8 border-white">
              <p className="text-white text-4xl font-bold mb-6 text-center">
                📢 LLAMANDO AHORA
              </p>

              <div className="bg-white rounded-2xl p-12 mb-8">
                <p className="text-slate-700 text-5xl font-bold text-center font-mono">
                  {llamadoActual.codigo_turno}
                </p>
              </div>

              <div className="bg-white rounded-2xl p-8">
                <p className="text-slate-700 text-center text-3xl font-bold">
                  📍 Diríjase a:
                </p>
                <p className="text-blue-600 text-center text-5xl font-bold mt-4">
                  {llamadoActual.destino}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center">
            <p className="text-6xl mb-4">⏳</p>
            <p className="text-4xl text-blue-300 font-bold">
              Esperando próximo turno...
            </p>
          </div>
        )}
      </div>

      {/* Historial - Abajo */}
      <div className="border-t-4 border-blue-400 pt-6">
        <p className="text-2xl font-bold text-blue-300 mb-4">
          📋 Últimos llamados:
        </p>
        <div className="grid grid-cols-5 gap-4">
          {historial.map((item, idx) => (
            <div key={idx} className="bg-slate-800 rounded-lg p-4 border-2 border-blue-400">
              <p className="text-sm text-blue-300 mb-2">Turno:</p>
              <p className="text-3xl font-bold text-yellow-400 text-center mb-3">
                {item.codigo_turno}
              </p>
              <p className="text-sm text-white text-center">→ {item.destino}</p>
              <p className="text-xs text-gray-400 mt-2 text-center">
                {item.timestamp.toLocaleTimeString("es-CO")}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Pie */}
      <div className="text-center mt-6 text-gray-400 text-lg">
        <p>Por favor permanezca atento a esta pantalla y esté preparado cuando sea llamado.</p>
      </div>
    </div>
  );
}
