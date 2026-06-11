// frontend/src/app/consultorio/page.tsx
// Dashboard de consultorio - MVP funcional

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api";
import { useWebSocket } from "@/hooks/useWebSocket";

export default function ConsultorioPage() {
  const router = useRouter();
  const [sedeId, setSedeId] = useState("");
  const [pendientes, setPendientes] = useState<any>(null);
  const [turnoEnAtencion, setTurnoEnAtencion] = useState<any>(null);
  const [cargando, setCargando] = useState(true);
  const [cronometro, setCronometro] = useState(0);
  const socket = useWebSocket(sedeId, "CONSULTORIO");

  useEffect(() => {
    const sedeIdFromLocal = localStorage.getItem("sedeId");
    if (sedeIdFromLocal) {
      setSedeId(sedeIdFromLocal);
    }
  }, []);

  useEffect(() => {
    if (!sedeId) return;

    cargarPendientes();

    socket?.on("turno:nuevo", cargarPendientes);
    socket?.on("turno:estado_cambio", cargarPendientes);

    const intervalo = setInterval(cargarPendientes, 5000);

    return () => {
      clearInterval(intervalo);
      socket?.off("turno:nuevo");
      socket?.off("turno:estado_cambio");
    };
  }, [sedeId, socket]);

  // Cronómetro
  useEffect(() => {
    if (!turnoEnAtencion) return;

    const intervalo = setInterval(() => {
      setCronometro((c) => c + 1);
    }, 1000);

    return () => clearInterval(intervalo);
  }, [turnoEnAtencion]);

  async function cargarPendientes() {
    try {
      const response = await apiClient.obtenerPendientesConsultorio(sedeId);
      setPendientes(response.data.data);
    } catch (error) {
      console.error("Error", error);
    } finally {
      setCargando(false);
    }
  }

  async function llamarSiguiente() {
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/consultorios/${pendientes.consultorio.id}/llamar`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${localStorage.getItem("accessToken")}`,
          },
        }
      );

      if (response.ok) {
        cargarPendientes();
      }
    } catch (error) {
      console.error("Error llamando turno", error);
    }
  }

  async function iniciarAtencion(turno: any) {
    setTurnoEnAtencion(turno);
    setCronometro(0);

    try {
      await apiClient.cambiarEstadoTurno(turno.id, {
        nuevo_estado: "EN_CONSULTA",
      });
      cargarPendientes();
    } catch (error) {
      console.error("Error", error);
    }
  }

  async function completarAtencion() {
    if (!turnoEnAtencion) return;

    try {
      await apiClient.cambiarEstadoTurno(turnoEnAtencion.id, {
        nuevo_estado: "COMPLETADO",
      });

      setTurnoEnAtencion(null);
      setCronometro(0);
      cargarPendientes();
    } catch (error) {
      console.error("Error", error);
    }
  }

  if (cargando || !pendientes) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  const formatCronometro = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  };

  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <h1 className="text-3xl font-bold text-gray-800">
            {pendientes.consultorio.nombre}
          </h1>
          <p className="text-gray-600">{pendientes.consultorio.especialidad}</p>
        </div>

        {/* Turno en atención */}
        {turnoEnAtencion && (
          <div className="bg-gradient-to-r from-blue-50 to-blue-100 border-2 border-blue-400 rounded-lg p-6 mb-6">
            <h2 className="text-2xl font-bold text-blue-800 mb-4">
              Atendiendo ahora
            </h2>
            <div className="grid grid-cols-2 gap-4 mb-6">
              <div>
                <p className="text-sm text-gray-600">Turno</p>
                <p className="text-4xl font-bold text-blue-600">
                  {turnoEnAtencion.codigo_turno}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm text-gray-600">Duración</p>
                <p className="text-4xl font-bold text-green-600">
                  {formatCronometro(cronometro)}
                </p>
              </div>
            </div>
            <div className="bg-white p-4 rounded mb-6">
              <p className="text-gray-700">
                <strong>{turnoEnAtencion.paciente_nombre}</strong>
              </p>
              <p className="text-sm text-gray-600">
                {turnoEnAtencion.tipo_servicio}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={completarAtencion}
                className="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold py-3 rounded-lg transition"
              >
                ✓ Completar atención
              </button>
              <button
                onClick={() => setTurnoEnAtencion(null)}
                className="flex-1 bg-gray-500 hover:bg-gray-600 text-white font-bold py-3 rounded-lg transition"
              >
                Pausar
              </button>
            </div>
          </div>
        )}

        {/* Pendientes */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-800">
              Pacientes pendientes ({pendientes.total})
            </h2>
            <button
              onClick={llamarSiguiente}
              disabled={pendientes.total === 0}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              📢 Llamar siguiente
            </button>
          </div>

          {pendientes.pendientes.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-gray-600 text-lg">No hay pacientes pendientes</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendientes.pendientes.map((turno: any) => (
                <div
                  key={turno.id}
                  className={`p-4 rounded-lg border-l-4 flex justify-between items-center ${
                    turno.es_prioritario
                      ? "bg-yellow-50 border-yellow-500"
                      : "bg-gray-50 border-gray-300"
                  }`}
                >
                  <div className="flex-1">
                    <p className="font-bold text-lg text-gray-800">
                      {turno.codigo_turno} {turno.es_prioritario && "⭐"}
                    </p>
                    <p className="text-gray-700">{turno.paciente_nombre}</p>
                    <p className="text-xs text-gray-600 mt-1">
                      Espera: {turno.tiempo_espera_minutos}m
                    </p>
                  </div>
                  <button
                    onClick={() => iniciarAtencion(turno)}
                    className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold transition"
                  >
                    Iniciar
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
