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
    const socket = io(WS_URL, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      setConectado(true);

      // Unirse a sala de sede
      if (options.sedeId) {
        socket.emit("join:sede", options.sedeId);
      }
      // Unirse a sala de módulo
      if (options.moduloId) {
        socket.emit("join:modulo", options.moduloId);
      }
      // Unirse a sala de consultorio
      if (options.consultorioId) {
        socket.emit("join:consultorio", options.consultorioId);
      }
      // Unirse a sala TV
      if (options.tvToken) {
        socket.emit("join:tv", options.tvToken);
      }
    });

    socket.on("disconnect", () => setConectado(false));

    // Eventos del sistema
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
  }, [options.sedeId, options.moduloId, options.consultorioId, options.tvToken]);

  const emit = useCallback((event: string, data?: unknown) => {
    socketRef.current?.emit(event, data);
  }, []);

  return { conectado, emit, socket: socketRef.current };
}
