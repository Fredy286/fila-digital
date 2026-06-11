// frontend/src/app/admisiones/page.tsx
// Dashboard de admisiones - MVP funcional

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import { apiClient } from "@/lib/api";
import { useWebSocket } from "@/hooks/useWebSocket";

export default function AdmisionesPage() {
  const router = useRouter();
  const { usuario } = useAuthStore();
  const [sedeId, setSedeId] = useState("");
  const [cola, setCola] = useState<any>(null);
  const [modulos, setModulos] = useState<any>(null);
  const [kpi, setKpi] = useState<any>(null);
  const [cargando, setCargando] = useState(true);
  const socket = useWebSocket(sedeId, "ADMISIONES");

  useEffect(() => {
    // Obtener sedeId del usuario
    const sedeIdFromLocal = localStorage.getItem("sedeId");
    if (sedeIdFromLocal) {
      setSedeId(sedeIdFromLocal);
    } else if (!usuario) {
      router.push("/login");
    }
  }, [usuario, router]);

  useEffect(() => {
    if (!sedeId) return;

    cargarDatos();

    // Escuchar eventos en tiempo real
    socket?.on("cola:actualizada", cargarDatos);
    socket?.on("turno:nuevo", cargarDatos);
    socket?.on("turno:estado_cambio", cargarDatos);

    const intervalo = setInterval(cargarDatos, 5000); // Actualizar cada 5s

    return () => {
      clearInterval(intervalo);
      socket?.off("cola:actualizada");
      socket?.off("turno:nuevo");
      socket?.off("turno:estado_cambio");
    };
  }, [sedeId, socket]);

  async function cargarDatos() {
    try {
      const [colaRes, modulosRes, kpiRes] = await Promise.all([
        apiClient.obtenerColaAdmisiones(sedeId),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/admisiones/${sedeId}/modulos`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("accessToken")}` },
        }).then((r) => r.json()),
        apiClient.obtenerKPI(sedeId),
      ]);

      setCola(colaRes.data.data);
      setModulos(modulosRes.data);
      setKpi(kpiRes.data.data);
    } catch (error) {
      console.error("Error cargando datos", error);
    } finally {
      setCargando(false);
    }
  }

  async function llamarSiguiente(moduloId: string) {
    try {
      const siguienteTurno = cola.turnos.find(
        (t: any) => t.estado === "EN_ESPERA" && (!moduloId || t.modulo_id === moduloId)
      );

      if (!siguienteTurno) {
        alert("No hay pacientes en espera");
        return;
      }

      await apiClient.cambiarEstadoTurno(siguienteTurno.id, {
        nuevo_estado: "LLAMADO",
        modulo_id: moduloId,
      });

      cargarDatos();
    } catch (error) {
      console.error("Error llamando turno", error);
    }
  }

  if (cargando || !kpi) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-700">Cargando...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-3xl font-bold text-gray-800">Dashboard Admisiones</h1>
              <p className="text-gray-600">Gestión de cola y módulos</p>
            </div>
            <button
              onClick={() => {
                localStorage.clear();
                router.push("/login");
              }}
              className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700"
            >
              Cerrar sesión
            </button>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
          <div className="bg-white rounded-lg shadow p-4">
            <p className="text-gray-600 text-sm">Total hoy</p>
            <p className="text-3xl font-bold text-blue-600">{kpi.totalTurnos}</p>
          </div>
          <div className="bg-white rounded-lg shadow p-4">
            <p className="text-gray-600 text-sm">Completados</p>
            <p className="text-3xl font-bold text-green-600">{kpi.completados}</p>
          </div>
          <div className="bg-white rounded-lg shadow p-4">
            <p className="text-gray-600 text-sm">En espera</p>
            <p className="text-3xl font-bold text-yellow-600">{kpi.enEspera}</p>
          </div>
          <div className="bg-white rounded-lg shadow p-4">
            <p className="text-gray-600 text-sm">No show</p>
            <p className="text-3xl font-bold text-red-600">{kpi.noShows}</p>
          </div>
          <div className="bg-white rounded-lg shadow p-4">
            <p className="text-gray-600 text-sm">T. promedio</p>
            <p className="text-3xl font-bold text-purple-600">
              {kpi.tiempoPromedioMinutos}m
            </p>
          </div>
        </div>

        {/* Módulos y Cola */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Módulos */}
          <div className="lg:col-span-1 space-y-4">
            <h2 className="text-xl font-bold text-gray-800 mb-4">Módulos</h2>
            {modulos?.data?.map((modulo: any) => (
              <div
                key={modulo.id}
                className={`p-4 rounded-lg border-2 ${
                  modulo.estado === "ACTIVO"
                    ? "bg-green-50 border-green-300"
                    : "bg-gray-50 border-gray-300"
                }`}
              >
                <h3 className="font-bold text-gray-800 mb-2">{modulo.nombre}</h3>
                <p className="text-sm text-gray-600 mb-2">
                  Estado: <strong>{modulo.estado}</strong>
                </p>
                {modulo.turno_actual && (
                  <div className="bg-white p-2 rounded mb-3 border-l-4 border-blue-500">
                    <p className="text-xs text-gray-600">Atendiendo</p>
                    <p className="font-bold text-blue-600">
                      {modulo.turno_actual.codigo_turno}
                    </p>
                    <p className="text-xs text-gray-600">
                      {modulo.turno_actual.paciente_nombre}
                    </p>
                  </div>
                )}
                <button
                  onClick={() => llamarSiguiente(modulo.id)}
                  className="w-full bg-blue-600 text-white py-2 rounded font-semibold hover:bg-blue-700 transition text-sm"
                >
                  Llamar siguiente
                </button>
              </div>
            ))}
          </div>

          {/* Cola General */}
          <div className="lg:col-span-3">
            <h2 className="text-xl font-bold text-gray-800 mb-4">
              Cola general ({cola?.en_espera} esperando)
            </h2>
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {cola?.turnos?.length === 0 ? (
                <div className="bg-white p-8 rounded-lg text-center text-gray-600">
                  <p>No hay pacientes en espera</p>
                </div>
              ) : (
                cola?.turnos?.map((turno: any, idx: number) => (
                  <div
                    key={turno.id}
                    className={`p-4 rounded-lg border-l-4 ${
                      turno.es_prioritario
                        ? "bg-yellow-50 border-yellow-500"
                        : "bg-white border-gray-300"
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-bold text-lg text-gray-800">
                          {turno.codigo_turno}
                          {turno.es_prioritario && " ⭐"}
                        </p>
                        <p className="text-gray-700">
                          {turno.paciente.nombre_completo}
                        </p>
                        <p className="text-xs text-gray-600 mt-1">
                          {turno.tipo_servicio}
                        </p>
                      </div>
                      <div className="text-right">
                        <span
                          className={`px-3 py-1 rounded text-xs font-semibold ${
                            turno.estado === "EN_ESPERA"
                              ? "bg-yellow-200 text-yellow-800"
                              : "bg-blue-200 text-blue-800"
                          }`}
                        >
                          {turno.estado}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
