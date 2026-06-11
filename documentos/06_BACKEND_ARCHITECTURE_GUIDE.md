# Backend Architecture — Implementación MVP

**Estado:** Componentes core implementados y listos para integración  
**Fecha:** Mayo 2025  
**Stack:** Node.js 20 + Fastify + Prisma + PostgreSQL + Redis  

---

## 📊 Resumen de lo Implementado

### ✅ Capa Base (Completada)

#### 1. **Tipos TypeScript** (`backend_src_types_index.ts`)
- ✅ 40+ interfaces de dominio
- ✅ DTOs para cliente/servidor
- ✅ Clases de errores personalizados
- ✅ Enums de estados (turno, módulo, rol)
- ✅ Tipos para WebSocket events

**Ubicación esperada:** `src/types/index.ts`

#### 2. **Validación con Zod** (`backend_src_schemas_validation.ts`)
- ✅ 15+ esquemas de validación
- ✅ Creación de turno (paciente)
- ✅ Cambios de estado (admisiones/consultorio)
- ✅ Derivaciones y reasignaciones
- ✅ Autenticación (login, refresh token)
- ✅ Helper `validarSchema()` con error handling

**Ubicación esperada:** `src/schemas/validation.ts`

#### 3. **Servidor Fastify** (`backend_src_server.ts`)
- ✅ Setup completo con todos los plugins
- ✅ JWT autenticación
- ✅ CORS configurado
- ✅ Rate limiting
- ✅ Health check endpoint
- ✅ Hooks de ciclo de vida
- ✅ Socket.IO integrado

**Ubicación esperada:** `src/server.ts`

#### 4. **Middleware** (`backend_src_middleware_all.ts`)
- ✅ Error handler centralizado
- ✅ Request logging
- ✅ Extracción de contexto de JWT
- ✅ Security headers
- ✅ Middleware de autenticación
- ✅ Middleware de autorización por permisos
- ✅ Validación de sede

**Ubicación esperada:** `src/middleware/index.ts`

### 🧠 Lógica de Negocio (Completada)

#### 5. **Clasificador de Turnos** (`backend_src_services_clasificador.ts`)
Implementa todas las reglas RN-01 a RN-07:
- ✅ RN-01: Sin cita → admisiones
- ✅ RN-02: Servicio administrativo → admisiones
- ✅ RN-03: Cita + servicio directo → consultorio
- ✅ RN-04: Determinación de prioridad
- ✅ RN-05: Detección de duplicados (4h)
- ✅ RN-06: Verificación sistema abierto
- ✅ RN-07: Verificación límite diario

**Incluye:**
- `ClasificadorTurno.clasificar()` - aplicar todas las reglas
- `GeneradorCodigoTurno.generar()` - crear A-001, C-042, PA-010
- `EstimadorTiempoAtencion.estimar()` - calcular tiempo de espera

**Ubicación esperada:** `src/services/clasificadorTurno.ts`

#### 6. **Servicio de Autenticación** (`backend_src_services_auth.ts`)
- ✅ Hash y verificación de contraseñas (bcrypt)
- ✅ Login con intentos fallidos y bloqueo (5 intentos → 15 min)
- ✅ Generación de JWT (access + refresh tokens)
- ✅ Refresh token rotación
- ✅ Logout
- ✅ Cambio de contraseña
- ✅ Reset de contraseña temporal

**Ubicación esperada:** `src/services/authService.ts`

#### 7. **Servicio de Turnos** (`backend_src_services_turno.ts`)
- ✅ Crear turno (con clasificación automática)
- ✅ Obtener turno por ID y por código
- ✅ Cambiar estado (con validación de máquina de estados)
- ✅ Derivar a consultorio
- ✅ Reasignar a módulo
- ✅ Devolver desde consultorio
- ✅ Cancelar
- ✅ Obtener cola de admisiones
- ✅ Registro automático de eventos

**Ubicación esperada:** `src/services/turnoService.ts`

#### 8. **Servicio de Auditoría** (`backend_src_services_audit.ts`)
Cumplimiento HABEAS DATA (Ley 1581 de 2012):
- ✅ Registro de accesos a datos personales
- ✅ Registro de actualizaciones
- ✅ Registro de solicitudes de supresión
- ✅ Historial de accesos por paciente
- ✅ Reporte de cumplimiento
- ✅ Detección de anomalías
- ✅ Sanitización de datos sensibles

**Ubicación esperada:** `src/services/auditLogService.ts`

---

## 🏗️ Arquitectura Global

```
┌─────────────────────────────────────────────────────────────────┐
│                       Cliente (Next.js)                          │
│  Paciente QR | Admisiones | Consultorio | TV                   │
└──────────────┬──────────────────────────────────────────────────┘
               │ HTTP + WebSocket
               ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Fastify Backend (3001)                        │
├──────────────────────────────────────────────────────────────────┤
│ MIDDLEWARE LAYER                                                 │
│  ├─ Security Headers                                            │
│  ├─ JWT Verification                                            │
│  ├─ Context Extraction                                          │
│  ├─ Request Logging                                             │
│  └─ Error Handling                                              │
├──────────────────────────────────────────────────────────────────┤
│ ROUTES (POR IMPLEMENTAR)                                        │
│  ├─ POST   /api/auth/login                                     │
│  ├─ POST   /api/auth/refresh                                   │
│  ├─ POST   /api/turnos                     (crear)             │
│  ├─ GET    /api/turnos/:id                 (obtener)           │
│  ├─ PATCH  /api/turnos/:id/estado          (cambiar estado)   │
│  ├─ POST   /api/turnos/:id/derivar         (derivar)          │
│  ├─ GET    /api/admisiones/:sedeId/cola    (cola)             │
│  ├─ PATCH  /api/modulos/:id/estado         (pausar/activar)   │
│  ├─ GET    /api/consultorios/:id/pendientes                   │
│  ├─ GET    /api/config/:sedeId             (configuración)    │
│  ├─ GET    /api/tv/:token/eventos          (para pantalla TV) │
│  └─ GET    /api/auditoria/...              (auditoría)        │
├──────────────────────────────────────────────────────────────────┤
│ SERVICES LAYER (IMPLEMENTADO)                                   │
│  ├─ AuthService          (login, tokens, permisos)             │
│  ├─ TurnoService         (CRUD turnos, cambios estado)         │
│  ├─ ClasificadorTurno    (reglas de negocio)                   │
│  ├─ AuditLogService      (HABEAS DATA, trazabilidad)           │
│  ├─ ModuloService        (POR IMPLEMENTAR)                     │
│  ├─ ConsultorioService   (POR IMPLEMENTAR)                     │
│  ├─ ConfigService        (POR IMPLEMENTAR)                     │
│  └─ TVService            (POR IMPLEMENTAR)                     │
├──────────────────────────────────────────────────────────────────┤
│ WEBSOCKET LAYER (POR IMPLEMENTAR)                               │
│  ├─ Rooms por sede                                              │
│  ├─ Broadcast de eventos de turno                              │
│  ├─ Update en tiempo real de cola                              │
│  └─ Notificaciones para pantalla TV                            │
├──────────────────────────────────────────────────────────────────┤
│ DATA LAYER                                                       │
│  ├─ Prisma Client (ORM type-safe)                              │
│  ├─ PostgreSQL (BD principal)                                  │
│  └─ Redis (cache, pub/sub, sesiones)                           │
└─────────────────────────────────────────────────────────────────┘
```

---

## 📝 Próximos Pasos

### Fase Inmediata (esta semana)

1. **Crear archivo `src/lib/prisma.ts`** (acceso a BD)
```typescript
import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();

// Middleware para logging de queries en desarrollo
if (process.env.NODE_ENV === "development") {
  prisma.$use(async (params, next) => {
    const before = Date.now();
    const result = await next(params);
    const after = Date.now();
    console.log(`Query ${params.model}.${params.action} tomó ${after - before}ms`);
    return result;
  });
}
```

2. **Crear routes** (basadas en especificación sección E)
   - `src/routes/auth.ts` - login, refresh, logout
   - `src/routes/turnos.ts` - crear, obtener, cambiar estado
   - `src/routes/admisiones.ts` - cola, llamar, derivar
   - `src/routes/consultorios.ts` - lista, llamar, completar
   - `src/routes/configuracion.ts` - CRUD config
   - `src/routes/tv.ts` - sesión, eventos
   - `src/routes/auditoria.ts` - logs

3. **Implementar WebSocket** (`src/websocket/setup.ts`)
   - Rooms por sede: `sede:abc123`
   - Salas por módulo: `modulo:1`, `modulo:2`, `modulo:3`
   - Sala de consultorios: `consultorio:C01`
   - Eventos:
     - `turno:nuevo` - nuevo turno creado
     - `turno:llamado` - turno fue llamado
     - `turno:estado_cambio` - cambio de estado
     - `cola:actualizada` - cola reordenada
     - `tv:llamado` - mostrar en pantalla TV

4. **Crear servicios faltantes**
   - `ModuloService` - pausar, activar, cambiar estado
   - `ConsultorioService` - listar, obtener pendientes
   - `ConfigService` - CRUD configuración
   - `TVService` - sesión, eventos, sincronización

### Fase 1 (Semana 2)

5. **Testing**
   - Tests unitarios para servicios
   - Tests E2E para flujos críticos
   - Test de carga (50 turnos simultáneos)

6. **Documentación**
   - Swagger/OpenAPI para APIs
   - Manual de usuario para paneles

---

## 🔑 Decisiones de Arquitectura

### Por qué esta estructura

| Decisión | Razón |
|----------|-------|
| **Service Layer** | Separar lógica de negocio de rutas permite testing y reutilización |
| **Middleware JWT** | Autenticación stateless, escalable, estándar en APIs modernas |
| **Zod Schemas** | Validación en cliente y servidor, source of truth única |
| **Prisma ORM** | Type-safe, migrations automáticas, excelente DX |
| **WebSocket rooms** | Broadcast selectivo, no saturar conexiones, bajo overhead |
| **Audit Log completo** | Cumplimiento legal, debugging, trazabilidad |
| **Error handling centralizado** | Consistencia en respuestas, manejo de edge cases |

---

## 🚀 Cómo Continuar

### Setup local inmediato

```bash
# 1. Copiar archivos generados a sus ubicaciones
cp backend_src_types_index.ts backend/src/types/index.ts
cp backend_src_schemas_validation.ts backend/src/schemas/validation.ts
cp backend_src_server.ts backend/src/server.ts
cp backend_src_middleware_all.ts backend/src/middleware/index.ts
cp backend_src_services_clasificador.ts backend/src/services/clasificadorTurno.ts
cp backend_src_services_auth.ts backend/src/services/authService.ts
cp backend_src_services_turno.ts backend/src/services/turnoService.ts
cp backend_src_services_audit.ts backend/src/services/auditLogService.ts

# 2. Crear archivo de Prisma client
mkdir -p backend/src/lib
cat > backend/src/lib/prisma.ts << 'EOF'
import { PrismaClient } from "@prisma/client";
export const prisma = new PrismaClient();
if (process.env.NODE_ENV === "development") {
  prisma.$use(async (params, next) => {
    const before = Date.now();
    const result = await next(params);
    const after = Date.now();
    console.log(`${params.model}.${params.action} - ${after - before}ms`);
    return result;
  });
}
EOF

# 3. Instalar dependencias del backend
cd backend
npm install

# 4. Setup base de datos
npm run db:migrate
npm run db:seed

# 5. Iniciar servidor
npm run dev
```

### Validar setup

```bash
# Terminal 1: Backend
npm run dev:backend
# Debería listar en puerto 3001

# Terminal 2: Test de health check
curl http://localhost:3001/health
# { "status": "ok", ... }

# Terminal 3: Test de creación de turno
curl -X POST http://localhost:3001/api/turnos \
  -H "Content-Type: application/json" \
  -d @- << 'EOF'
{
  "sede_id": "[ID de sede del seed]",
  "tipo_documento": "CC",
  "numero_documento": "9999999999",
  "nombre_completo": "Test Patient",
  "fecha_nacimiento": "1990-01-01",
  "tipo_servicio": "Medicina general",
  "tiene_cita": false,
  "es_prioritario": false,
  "consentimiento": true
}
EOF
```

---

## 📚 Documentación por Archivo

### `backend_src_types_index.ts`
**¿Qué es?** Fuente de verdad para tipos de datos  
**Cuándo modificar:** Agregar nuevos DTOs, errores personalizados  
**Dependencias:** Ninguna  
**Dependencias desde:** Todos los servicios y rutas

### `backend_src_schemas_validation.ts`
**¿Qué es?** Validación compartida client/server  
**Cuándo modificar:** Nuevas validaciones, cambiar reglas de validación  
**Dependencias:** Zod (npm)  
**Dependencias desde:** Rutas, servicios

### `backend_src_services_clasificador.ts`
**¿Qué es?** Motor de lógica de negocio de turnos  
**Cuándo modificar:** Cambiar reglas RN-01 a RN-07  
**Dependencias:** Prisma, tipos  
**Dependencias desde:** TurnoService

### `backend_src_services_turno.ts`
**¿Qué es?** CRUD de turnos + estado machine  
**Cuándo modificar:** Nuevas operaciones, cambios de estado  
**Dependencias:** ClasificadorTurno, Prisma, tipos  
**Dependencias desde:** Ruta POST /api/turnos, WebSocket

### `backend_src_services_audit.ts`
**¿Qué es?** Auditoría y HABEAS DATA  
**Cuándo modificar:** Nuevas acciones a auditar  
**Dependencias:** Prisma  
**Dependencias desde:** Middleware, servicios

---

## ⚠️ Consideraciones Críticas

1. **JWT Secret:** Cambiar `JWT_SECRET` en producción (mínimo 64 caracteres)
2. **CORS:** Actualizar `CORS_ORIGINS` con dominios reales
3. **Rate Limiting:** Ajustar según carga esperada
4. **Logging:** En producción enviar a Sentry/Logtail
5. **Database:** Backups automáticos de PostgreSQL
6. **Redis:** Usar Upstash o similar en producción

---

**Siguiente paso recomendado:** Generar routes y WebSocket setup

