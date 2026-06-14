// frontend/src/app/login/page.tsx
// Página de autenticación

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

      // Guardar tokens en localStorage (access_token para que api.ts lo lea)
      localStorage.setItem("access_token", resultado.accessToken);
      localStorage.setItem("refresh_token", resultado.refreshToken);
      const sedeId = resultado.usuario.sedeRoles?.[0]?.sede?.id || "";
      if (sedeId) localStorage.setItem("sedeId", sedeId);

      // Redirigir según rol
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
    <div className="min-h-screen bg-gradient-to-br from-blue-600 via-blue-500 to-indigo-600 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Card principal */}
        <div className="bg-white rounded-2xl shadow-2xl p-8">
          {/* Logo */}
          <div className="text-center mb-8">
            <div className="text-6xl mb-3">🏥</div>
            <h1 className="text-3xl font-bold text-gray-800">Fila Digital</h1>
            <p className="text-gray-600 mt-2">Portal de personal clínico</p>
          </div>

          {/* Formulario */}
          <form onSubmit={handleLogin} className="space-y-4">
            {/* Email */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                📧 Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="usuario@clinica.local"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                required
              />
            </div>

            {/* Contraseña */}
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
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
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

            {/* Error */}
            {error && (
              <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded text-sm text-red-700">
                ❌ {error}
              </div>
            )}

            {/* Botón login */}
            <button
              type="submit"
              disabled={cargando || !email || !password}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed mt-6"
            >
              {cargando ? "Ingresando..." : "Ingresar"}
            </button>
          </form>

          {/* Separador */}
          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-300"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-2 bg-white text-gray-600">O accede con</span>
            </div>
          </div>

          {/* Credenciales de prueba */}
          <div className="bg-blue-50 rounded-lg p-4 space-y-3">
            <p className="text-sm font-semibold text-gray-800 mb-3">
              🧪 Credenciales de prueba:
            </p>
            <div className="space-y-2">
              <div className="text-xs">
                <p className="font-semibold text-gray-700">Admisiones:</p>
                <p className="text-gray-600 font-mono">j.lopez@admisiones.local</p>
                <p className="text-gray-600 font-mono">Admin123!@#</p>
              </div>
              <div className="text-xs">
                <p className="font-semibold text-gray-700 mt-3">Consultorio:</p>
                <p className="text-gray-600 font-mono">dr.perez@consultorio.local</p>
                <p className="text-gray-600 font-mono">Admin123!@#</p>
              </div>
              <div className="text-xs">
                <p className="font-semibold text-gray-700 mt-3">Admin:</p>
                <p className="text-gray-600 font-mono">admin@fila-digital.local</p>
                <p className="text-gray-600 font-mono">Admin123!@#</p>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-6 text-center text-xs text-gray-500">
            <p>Fila Digital v1.0 | Sistema de turnos sin filas</p>
            <p className="mt-1">Clínica Famisanar - Bucaramanga, Colombia</p>
          </div>
        </div>

        {/* Link paciente */}
        <div className="mt-6 text-center">
          <p className="text-white text-sm">
            ¿Eres paciente?
            <a href="/paciente" className="ml-2 font-semibold hover:underline">
              Solicitar turno →
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
