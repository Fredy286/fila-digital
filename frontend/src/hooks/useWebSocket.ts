// frontend/src/hooks/useWebSocket.ts — Hook para conexión WebSocket con Socket.IO

"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { io, Socket } from "socket.io-client";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:3001";

interface UseWebSocketOptions {
  sedeId?: string;
  moduloId?: string;
  consultorioId?: string;
  tvToken?: string;
  tvSedeId?: string;
  onTurnoNuevo?: (turno: unknown) => void;
  onTurnoLlamado?: (data: unknown) => void;
  onTurnoEstadoCambio?: (data: unknown) => void;
  onColaActualizada?: (data: unknown) => void;
  onTvLlamado?: (data: unknown) => void;
}

export function useWebSocket(options: UseWebSocketOptions) {
  const socketRef = useRef<Socket | null>(null);
  const [conectado, setConectado] = useState(false);

  useEffect(() => {
    const token =
      typeof window !== "undefined"
        ? localStorage.getItem("access_token") || undefined
        : undefined;

    const socket = io(WS_URL, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      auth: token ? { token } : undefined,
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      setConectado(true);

      // Unirse a sala de módulo (admisiones)
      if (options.moduloId) {
        socket.emit("admisiones:registrar-modulo", { modulo_id: options.moduloId });
      }

      // Unirse a consultorio específico
      if (options.consultorioId) {
        socket.emit("consultorio:registrar", { consultorio_id: options.consultorioId });
      }

      // Conectar pantalla TV
      if (options.tvToken && options.tvSedeId) {
        socket.emit("tv:conectar", { token: options.tvToken, sede_id: options.tvSedeId });
      }
    });

    socket.on("disconnect", () => setConectado(false));

    if (options.onTurnoNuevo) {
      socket.on("turno:nuevo", options.onTurnoNuevo);
    }
    if (options.onTurnoLlamado) {
      socket.on("turno:llamado", options.onTurnoLlamado);
    }
    if (options.onTurnoEstadoCambio) {
      socket.on("turno:estado_cambio", options.onTurnoEstadoCambio);
    }
    if (options.onColaActualizada) {
      socket.on("cola:actualizada", options.onColaActualizada);
    }
    if (options.onTvLlamado) {
      socket.on("tv:llamado", options.onTvLlamado);
    }

    return () => {
      socket.disconnect();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.sedeId, options.moduloId, options.consultorioId, options.tvToken, options.tvSedeId]);

  const emit = useCallback((event: string, data?: unknown) => {
    socketRef.current?.emit(event, data);
  }, []);

  return { conectado, emit, socket: socketRef.current };
}
