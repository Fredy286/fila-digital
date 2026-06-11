// frontend/src/app/paciente/page.tsx
// Página de formulario QR para pacientes - MVP completamente funcional

"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiClient } from "@/lib/api";
import Image from "next/image";

const TIPOS_SERVICIO = [
  "Consulta externa programada",
  "Urgencias ambulatorias",
  "Laboratorio clínico",
  "Imágenes diagnósticas",
  "Salud oral",
  "Medicina general",
  "Especialistas",
  "Trámites administrativos",
];

export default function PacientePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sedeId = searchParams.get("sede_id") || "";

  const [paso, setPaso] = useState(1);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [turnoGenerado, setTurnoGenerado] = useState<any>(null);

  const [formData, setFormData] = useState({
    tipo_documento: "CC",
    numero_documento: "",
    nombre_completo: "",
    fecha_nacimiento: "",
    tipo_servicio: "",
    tiene_cita: false,
    numero_cita: "",
    es_prioritario: false,
    tipo_prioridad: "NINGUNO",
    consentimiento: false,
  });

  function handleInputChange(
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) {
    const { name, value, type } = e.target;
    setFormData({
      ...formData,
      [name]:
        type === "checkbox" ? (e.target as HTMLInputElement).checked : value,
    });
  }

  async function handleSubmitFormulario() {
    setError("");

    // Validaciones básicas
    if (!formData.numero_documento || !formData.nombre_completo) {
      setError("Por favor complete todos los campos");
      return;
    }

    if (!formData.tipo_servicio) {
      setError("Seleccione un tipo de servicio");
      return;
    }

    if (!formData.consentimiento) {
      setError("Debe aceptar el tratamiento de datos");
      return;
    }

    setCargando(true);

    try {
      const response = await apiClient.crearTurno(sedeId, {
        ...formData,
        fecha_nacimiento: new Date(formData.fecha_nacimiento).toISOString(),
      });

      setTurnoGenerado(response.data.data);
      setPaso(4); // Ir a confirmación
    } catch (err: any) {
      setError(
        err.response?.data?.error?.message ||
          "Error al crear turno. Intente nuevamente."
      );
    } finally {
      setCargando(false);
    }
  }

  // PASO 1: Introducción
  if (paso === 1) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-blue-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
          <div className="text-center mb-8">
            <div className="w-20 h-20 mx-auto mb-4 bg-blue-100 rounded-full flex items-center justify-center">
              <span className="text-4xl">🏥</span>
            </div>
            <h1 className="text-3xl font-bold text-gray-800 mb-2">
              Fila Digital
            </h1>
            <p className="text-gray-600">Sistema de turnos sin filas</p>
          </div>

          <div className="bg-blue-50 border-l-4 border-blue-500 p-4 mb-6 rounded">
            <h2 className="font-semibold text-gray-800 mb-2">Bienvenido</h2>
            <p className="text-sm text-gray-700 leading-relaxed">
              Aquí puede solicitar su turno de atención de forma rápida y segura.
              Solo le tomaremos 2-3 minutos.
            </p>
          </div>

          <div className="space-y-3 mb-6">
            <div className="flex items-start">
              <span className="text-green-500 font-bold mr-3">✓</span>
              <p className="text-sm text-gray-700">
                Sin filas, espere sentado
              </p>
            </div>
            <div className="flex items-start">
              <span className="text-green-500 font-bold mr-3">✓</span>
              <p className="text-sm text-gray-700">
                Enrutamiento automático a su servicio
              </p>
            </div>
            <div className="flex items-start">
              <span className="text-green-500 font-bold mr-3">✓</span>
              <p className="text-sm text-gray-700">Sus datos protegidos</p>
            </div>
          </div>

          <button
            onClick={() => setPaso(2)}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition"
          >
            Solicitar mi turno →
          </button>
        </div>
      </div>
    );
  }

  // PASO 2: Datos personales y servicio
  if (paso === 2) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-blue-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
          <h2 className="text-2xl font-bold text-gray-800 mb-6">
            Paso 1 de 3: Sus datos
          </h2>

          {error && (
            <div className="bg-red-50 border-l-4 border-red-500 p-3 mb-4 rounded text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="space-y-4 mb-6">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Tipo de documento
              </label>
              <select
                name="tipo_documento"
                value={formData.tipo_documento}
                onChange={handleInputChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="CC">Cédula de ciudadanía</option>
                <option value="TI">Tarjeta de identidad</option>
                <option value="CE">Cédula de extranjería</option>
                <option value="PA">Pasaporte</option>
                <option value="RC">Registro civil</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Número de documento *
              </label>
              <input
                type="text"
                name="numero_documento"
                value={formData.numero_documento}
                onChange={handleInputChange}
                placeholder="1234567890"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Nombre completo *
              </label>
              <input
                type="text"
                name="nombre_completo"
                value={formData.nombre_completo}
                onChange={handleInputChange}
                placeholder="Juan Carlos García"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Fecha de nacimiento *
              </label>
              <input
                type="date"
                name="fecha_nacimiento"
                value={formData.fecha_nacimiento}
                onChange={handleInputChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                ¿Para qué servicio viene? *
              </label>
              <select
                name="tipo_servicio"
                value={formData.tipo_servicio}
                onChange={handleInputChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="">Seleccione un servicio</option>
                {TIPOS_SERVICIO.map((servicio) => (
                  <option key={servicio} value={servicio}>
                    {servicio}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="flex items-center">
                <input
                  type="checkbox"
                  name="tiene_cita"
                  checked={formData.tiene_cita}
                  onChange={handleInputChange}
                  className="w-4 h-4 text-blue-600 rounded"
                />
                <span className="ml-2 text-sm text-gray-700">
                  Tengo cita programada
                </span>
              </label>
            </div>

            {formData.tiene_cita && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Número de cita
                </label>
                <input
                  type="text"
                  name="numero_cita"
                  value={formData.numero_cita}
                  onChange={handleInputChange}
                  placeholder="Ej: LAB-2025-001"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            )}
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => setPaso(1)}
              className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 font-semibold rounded-lg hover:bg-gray-50 transition"
            >
              ← Atrás
            </button>
            <button
              onClick={() => setPaso(3)}
              className="flex-1 px-4 py-2 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition disabled:opacity-50"
              disabled={!formData.numero_documento || !formData.nombre_completo}
            >
              Continuar →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // PASO 3: Prioridad y consentimiento
  if (paso === 3) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-blue-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
          <h2 className="text-2xl font-bold text-gray-800 mb-6">
            Paso 2 de 3: Información importante
          </h2>

          <div className="space-y-4 mb-6">
            <div className="bg-yellow-50 border border-yellow-200 p-4 rounded">
              <label className="flex items-start cursor-pointer">
                <input
                  type="checkbox"
                  name="es_prioritario"
                  checked={formData.es_prioritario}
                  onChange={handleInputChange}
                  className="mt-1 w-4 h-4 text-yellow-600 rounded"
                />
                <div className="ml-3">
                  <p className="font-semibold text-gray-800">¿Es usted...?</p>
                  <p className="text-sm text-gray-600">
                    Adulto mayor (≥60 años), gestante o con discapacidad
                  </p>
                </div>
              </label>
            </div>

            {formData.es_prioritario && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Tipo de prioridad
                </label>
                <select
                  name="tipo_prioridad"
                  value={formData.tipo_prioridad}
                  onChange={handleInputChange}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                >
                  <option value="ADULTO_MAYOR">Adulto mayor (≥60 años)</option>
                  <option value="MATERNA">Gestante o posparto</option>
                  <option value="DISCAPACIDAD">Persona con discapacidad</option>
                </select>
              </div>
            )}

            <div className="bg-blue-50 border border-blue-200 p-4 rounded">
              <label className="flex items-start cursor-pointer">
                <input
                  type="checkbox"
                  name="consentimiento"
                  checked={formData.consentimiento}
                  onChange={handleInputChange}
                  className="mt-1 w-4 h-4 text-blue-600 rounded"
                  required
                />
                <div className="ml-3">
                  <p className="text-sm text-gray-700">
                    Autorizo el tratamiento de mis datos personales conforme a
                    la Ley 1581 de 2012 (Habeas Data)
                  </p>
                </div>
              </label>
            </div>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => setPaso(2)}
              className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 font-semibold rounded-lg hover:bg-gray-50"
            >
              ← Atrás
            </button>
            <button
              onClick={handleSubmitFormulario}
              disabled={!formData.consentimiento || cargando}
              className="flex-1 px-4 py-2 bg-green-600 text-white font-semibold rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {cargando ? "Procesando..." : "Obtener turno ✓"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // PASO 4: Confirmación de turno
  if (paso === 4 && turnoGenerado) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-green-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md text-center">
          <div className="text-6xl mb-4">✅</div>

          <h2 className="text-3xl font-bold text-green-600 mb-2">
            ¡Turno registrado!
          </h2>

          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-6 rounded-xl mb-6">
            <p className="text-sm text-gray-600 mb-2">Su número de turno</p>
            <p className="text-5xl font-bold text-blue-600 font-mono mb-4">
              {turnoGenerado.codigo_turno}
            </p>
            <p className="text-gray-700">Paciente: {turnoGenerado.paciente.nombre_completo}</p>
          </div>

          <div className="bg-blue-50 p-4 rounded-lg mb-6">
            <p className="text-lg font-semibold text-gray-800 mb-2">
              📍 Dirígete a: SALA DE ESPERA
            </p>
            <p className="text-gray-700 text-sm">
              Te llamaremos por tu turno en la pantalla. El tiempo estimado es{" "}
              <strong>~{turnoGenerado.tiempo_estimado} minutos</strong>
            </p>
          </div>

          <div className="bg-yellow-50 border border-yellow-200 p-4 rounded-lg mb-6">
            <p className="text-sm text-gray-700">
              💡 <strong>Consejo:</strong> Mantén tu celular contigo para ver el
              estado de tu turno en tiempo real.
            </p>
          </div>

          <button
            onClick={() => window.location.reload()}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition"
          >
            Nuevo turno
          </button>
        </div>
      </div>
    );
  }

  return null;
}
