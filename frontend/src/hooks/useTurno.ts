// frontend/src/hooks/useTurno.ts — Hook para polling del estado del turno

"use client";

import { useState, useEffect, useCallback } from "react";
import { apiClient } from "@/lib/api";

interface TurnoEstado {
  id: string;
  codigo_turno: string;
  estado: string;
  tipo_cola: string;
  tiempo_estimado: number | null;
  modulo_id: string | null;
  consultorio_id: string | null;
  posicion_cola?: number;
  modulo?: { numero: number; nombre: string } | null;
  consultorio?: { codigo: string; nombre: string; profesional: string } | null;
}

export function useTurno(turnoId: string | null) {
  const [turno, setTurno] = useState<TurnoEstado | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTurno = useCallback(async () => {
    if (!turnoId) return;
    try {
      const data = await apiClient.obtenerTurno(turnoId);
      setTurno(data.turno ?? data);
      setError(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error obteniendo turno";
      setError(msg);
    }
  }, [turnoId]);

  useEffect(() => {
    if (!turnoId) return;

    setCargando(true);
    fetchTurno().finally(() => setCargando(false));

    // Polling cada 10 segundos mientras el turno está activo
    const interval = setInterval(() => {
      fetchTurno();
    }, 10000);

    return () => clearInterval(interval);
  }, [turnoId, fetchTurno]);

  return { turno, cargando, error, refetch: fetchTurno };
}
