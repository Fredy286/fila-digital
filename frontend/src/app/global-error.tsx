"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="es">
      <body>
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f3f4f6", padding: "1rem" }}>
          <div style={{ background: "white", borderRadius: "1rem", padding: "2rem", maxWidth: "400px", textAlign: "center", boxShadow: "0 4px 24px rgba(0,0,0,0.08)" }}>
            <p style={{ fontSize: "2.5rem", marginBottom: "1rem" }}>⚠️</p>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "#1f2937", marginBottom: "0.5rem" }}>
              Error del sistema
            </h2>
            <p style={{ color: "#6b7280", fontSize: "0.875rem", marginBottom: "1.5rem" }}>
              Ocurrió un error inesperado. Por favor intente de nuevo.
            </p>
            <button
              onClick={reset}
              style={{ background: "#1e3a8a", color: "white", border: "none", borderRadius: "0.5rem", padding: "0.75rem 1.5rem", fontWeight: 600, cursor: "pointer", fontSize: "0.875rem" }}
            >
              Reintentar
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
