"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuthStore();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [mostrarPassword, setMostrarPassword] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setCargando(true);

    try {
      const resultado = await login(email, password);

      localStorage.setItem("access_token", resultado.accessToken);
      localStorage.setItem("refresh_token", resultado.refreshToken);
      const sedeId = resultado.usuario.sedeRoles?.[0]?.sede?.id || "";
      if (sedeId) localStorage.setItem("sedeId", sedeId);

      const rol = resultado.usuario.sedeRoles?.[0]?.rol?.nombre;
      if (rol === "SUPERADMIN" || rol === "COORDINADOR_SEDE") {
        router.push("/admin");
      } else if (rol === "ADMISIONES") {
        router.push("/admisiones");
      } else if (rol === "CONSULTORIO" || rol === "MEDICO") {
        router.push("/consultorio");
      } else {
        router.push("/admisiones");
      }
    } catch (err: any) {
      setError(
        err.response?.data?.error?.message ||
          err.message ||
          "Email o contraseña incorrecta. Intente de nuevo."
      );
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="relative min-h-screen bg-transparent flex items-center justify-center p-4 overflow-hidden">
      {/* Decoración de fondo */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-24 -left-24 w-80 h-80 rounded-full bg-blue-200/40 blur-3xl" />
        <div className="absolute -bottom-20 -right-20 w-72 h-72 rounded-full bg-indigo-200/40 blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-40 rounded-full bg-blue-100/30 blur-2xl" />
      </div>

      <div className="relative w-full max-w-md">
        {/* Card principal */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          {/* Logo */}
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-blue-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-gray-900">Fila Digital</h1>
            <p className="text-gray-500 mt-1 text-sm">Portal de personal clínico</p>
          </div>

          {/* Formulario */}
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                📧 Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="usuario@clinica.local"
                className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent transition bg-gray-50"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                🔐 Contraseña
              </label>
              <div className="relative">
                <input
                  type={mostrarPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent transition bg-gray-50"
                  required
                />
                <button
                  type="button"
                  onClick={() => setMostrarPassword(!mostrarPassword)}
                  className="absolute right-3 top-3 text-gray-600 hover:text-gray-800"
                >
                  {mostrarPassword ? "🙈" : "👁️"}
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 p-4 rounded-xl text-sm text-red-700">
                ❌ {error}
              </div>
            )}

            <button
              type="submit"
              disabled={cargando || !email || !password}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-3 rounded-xl transition disabled:opacity-50 disabled:cursor-not-allowed mt-2"
            >
              {cargando ? "Ingresando..." : "Ingresar"}
            </button>
          </form>

          {/* Acceso admin */}
          <div className="mt-6 bg-blue-50 border border-blue-100 rounded-xl p-4">
            <p className="text-xs font-semibold text-gray-700 mb-2">🔑 Acceso administrador:</p>
            <p className="text-xs text-gray-500 font-mono">admin@fila-digital.local</p>
            <p className="text-xs text-gray-500 font-mono">Admin123!@#</p>
          </div>

          {/* Footer */}
          <div className="mt-6 text-center text-xs text-gray-400">
            <p>Fila Digital v1.0 — Sistema de gestión de turnos</p>
            <p className="mt-1">Piedecuesta, Santander</p>
          </div>
        </div>

        {/* Link paciente */}
        <div className="mt-5 text-center">
          <p className="text-gray-500 text-sm">
            ¿Eres paciente?{" "}
            <a href="/paciente" className="text-blue-600 font-semibold hover:underline">
              Solicitar turno →
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
