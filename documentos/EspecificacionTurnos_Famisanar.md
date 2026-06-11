# Sistema de Gestión de Turnos con QR — Sede Famisanar
## Especificación Funcional y Técnica v1.0

**Preparado por:** Arquitectura de Producto  
**Fecha:** Mayo 2025  
**Estado:** Borrador para revisión técnica  
**Confidencialidad:** Uso interno — No distribuir  

---

# TABLA DE CONTENIDOS

- A. Resumen Ejecutivo del Producto
- B. Flujo Operativo Completo
- C. Reglas de Negocio
- D. Mapa de Dashboards
- E. Historias de Usuario por Rol
- F. Arquitectura Técnica Recomendada
- G. Modelo de Datos Propuesto
- H. Estados del Turno y Diagrama de Transición
- I. Wireframes Textuales de Cada Dashboard
- J. Backlog MVP por Fases
- K. Riesgos Operativos y Mitigaciones
- L. Prompt Adicional para Generación de Código MVP

---

# A. RESUMEN EJECUTIVO DEL PRODUCTO

## Nombre del producto
**Fila Digital** — Sistema de Gestión de Turnos con QR para Sedes Clínicas

## Problema que resuelve
Las filas físicas en recepción ambulatoria de clínicas generan congestión, pérdida de tiempo, fricción para el personal de admisiones y una experiencia deficiente para el paciente. No existe trazabilidad clara de quién llegó, cuándo, a qué servicio, ni cuánto tardó cada etapa de atención.

## Propuesta de valor
Un paciente escanea un código QR desde su celular en la sala de espera, registra sus datos en menos de 2 minutos, recibe un turno digital y puede sentarse. El sistema clasifica automáticamente si debe pasar por admisiones o ir directamente al consultorio. El personal de admisiones y consultorios trabaja desde paneles web en tiempo real. Una pantalla de televisor muestra los llamados de forma visible y accesible para todos.

## Alcance del MVP
- 1 sede operativa (Sede Famisanar piloto)
- 3 módulos de admisiones simultáneos
- N consultorios configurables
- 4 interfaces: paciente QR, admisiones, consultorios, pantalla TV
- Tiempo real vía WebSockets
- Escalable a múltiples sedes en fase 2

## Indicadores de éxito esperados
| Indicador | Línea base actual | Meta con sistema |
|-----------|-------------------|-----------------|
| Tiempo promedio de espera en admisiones | Sin dato formal | Reducir 30% en 3 meses |
| Congestión física en recepción | Alta | Eliminación de fila física |
| Trazabilidad de turno | 0% | 100% por turno |
| Pacientes enrutados directamente a consultorio | 0% | >40% del flujo total |
| Satisfacción de funcionarios (NPS interno) | Sin dato | >70 en 6 meses |

---

# B. FLUJO OPERATIVO COMPLETO

## B1. Visión general del ciclo de vida de un turno

```
PACIENTE LLEGA A SEDE
        │
        ▼
[Escanea QR en sala de espera]
        │
        ▼
[Formulario en celular: tipo servicio + datos básicos + consentimiento]
        │
        ▼
[Sistema clasifica: ¿necesita admisiones?]
        │
   ┌────┴────┐
  SÍ        NO
   │         │
   ▼         ▼
[Cola     [Cola directa
admisiones] consultorio]
   │         │
   ▼         │
[Admisiones llama turno]
   │         │
   ▼         │
[Paciente va al módulo]
   │         │
   ▼         │
[Admisiones valida docs, registra en sistema]
   │         │
   ▼         │
[Admisiones deriva a consultorio] ─────────┘
        │
        ▼
[Consultorio llama turno — TV muestra llamado]
        │
        ▼
[Paciente entra a consulta]
        │
        ▼
[Médico/consultorio marca: COMPLETADO]
        │
        ▼
[Turno cerrado — datos almacenados para auditoría]
```

## B2. Flujo detallado paso a paso

### PASO 1 — Llegada del paciente
- El paciente llega a la sede y ve el código QR en la entrada o sala de espera (impreso o en pantalla).
- El QR puede ser estático (URL fija) o dinámico (URL con token de sesión de día).
- El QR redirige a una URL del sistema: `https://turnos.famisanar.co/sede/[id-sede]/nuevo`

### PASO 2 — Registro en formulario móvil
El paciente completa el formulario en su celular:

**Campos del formulario:**

| Campo | Tipo | Obligatorio | Validación |
|-------|------|-------------|------------|
| Tipo de documento | Select (CC, TI, CE, PA, RC) | Sí | Lista predefinida |
| Número de documento | Texto numérico | Sí | 5–12 dígitos |
| Nombre completo | Texto | Sí | 3–80 caracteres |
| Fecha de nacimiento | Fecha | Sí | Formato DD/MM/AAAA |
| Tipo de servicio | Select (ver lista) | Sí | Lista configurable por sede |
| ¿Tiene cita programada? | Sí / No | Sí | Radio button |
| Número de cita (si tiene) | Texto alfanumérico | Condicional | Si respondió Sí |
| ¿Es paciente prioritario? | Sí / No | Sí | Radio button |
| Tipo de prioridad | Select | Condicional | Adulto mayor (≥60), Materna, Discapacidad, Ninguna |
| Consentimiento tratamiento de datos | Checkbox | Sí | No puede continuar sin aceptar |

**Tipos de servicio disponibles (configurables):**
- Consulta externa programada
- Urgencias ambulatorias
- Laboratorio clínico
- Imágenes diagnósticas
- Salud oral
- Medicina general
- Especialistas
- Trámites administrativos / Afiliaciones
- Otros

### PASO 3 — Clasificación automática del sistema

El motor de clasificación evalúa las respuestas y aplica las reglas de negocio (ver sección C):

**Resultado A — Cola de Admisiones:**
- Paciente sin cita
- Tipo de servicio que requiere validación administrativa
- Paciente con documentación incompleta (flag del sistema)
- Paciente que seleccionó "Trámites administrativos"

**Resultado B — Cola Directa a Consultorio:**
- Paciente con cita confirmada + número de cita válido
- Tipo de servicio de bajo riesgo administrativo (ej. laboratorio con orden)
- Configuración del servicio marcada como "sin paso por admisiones"

### PASO 4 — Generación del turno
- El sistema genera un turno con prefijo según cola asignada:
  - Admisiones: `A-001`, `A-002`...
  - Consultorio directo: `C-001`, `C-002`...
  - Prioritario admisiones: `PA-001`
  - Prioritario consultorio: `PC-001`
- El turno se muestra en pantalla del celular con:
  - Número de turno
  - Cola asignada
  - Tiempo estimado de espera
  - Instrucciones de sala de espera

### PASO 5 — Espera del paciente
- El paciente permanece sentado.
- En su celular puede ver el estado de su turno en tiempo real (actualización automática vía polling o WebSocket).
- La pantalla de TV también muestra los llamados.

### PASO 6 — Llamado por Admisiones (si aplica)
- El funcionario de admisiones presiona "Llamar siguiente" o llama un turno específico.
- La pantalla TV muestra: `TURNO A-007 — MÓDULO 2` con sonido.
- El estado del turno cambia a `LLAMADO`.
- El paciente se dirige al módulo indicado.

### PASO 7 — Atención en Admisiones
- El funcionario marca "Llegó" cuando el paciente se presenta en el módulo.
- Estado: `EN_ADMISIONES`
- Valida documentos, registra en el sistema interno de la clínica (HIS), actualiza datos si es necesario.
- Estado: `REGISTRADO`

### PASO 8 — Derivación a Consultorio
- Admisiones selecciona el consultorio o especialidad destino.
- El sistema agrega el turno a la cola del consultorio correspondiente.
- Estado: `DERIVADO_A_CONSULTORIO`
- La pantalla TV NO muestra este cambio todavía (espera llamado del consultorio).

### PASO 9 — Llamado por Consultorio
- El médico o auxiliar en el consultorio presiona "Llamar" para el próximo paciente de su lista.
- La pantalla TV muestra: `TURNO C-012 — CONSULTORIO 3 — DR. GÓMEZ`
- Estado: `LLAMADO_A_CONSULTORIO`

### PASO 10 — Atención en Consultorio
- El consultorio confirma "Llegó" / "Iniciar atención".
- Estado: `EN_CONSULTA`

### PASO 11 — Cierre del Turno
- El consultorio marca "Completado".
- Estado: `COMPLETADO`
- El sistema registra: hora inicio, hora fin, duración total, duración en cada etapa.

### PASO 12 — Casos especiales

**Paciente no se presenta cuando es llamado:**
- Después de N minutos configurables (ej. 5 min), el sistema puede marcar el turno como `NO_SHOW` automáticamente, o el funcionario lo hace manualmente.
- Se envía un segundo llamado opcional antes de marcarlo.

**Devolución por documentación faltante:**
- El consultorio puede devolver un paciente a admisiones.
- Estado: `DEVUELTO_A_ADMISIONES`
- El turno vuelve a la cola de admisiones con prioridad y con observación visible.

**Cancelación:**
- El paciente puede cancelar desde su celular (solo si el turno está en estado `EN_ESPERA`).
- El funcionario puede cancelar desde el panel en cualquier estado.
- Estado: `CANCELADO`

---

# C. REGLAS DE NEGOCIO

## C1. Reglas de Clasificación y Enrutamiento

| ID | Regla | Condición | Acción |
|----|-------|-----------|--------|
| RN-01 | Paciente sin cita → admisiones | `tieneCita == false` | Cola admisiones |
| RN-02 | Servicio administrativo → admisiones | `tipoServicio IN [TRAMITES, AFILIACIONES]` | Cola admisiones |
| RN-03 | Cita válida + servicio directo → consultorio | `tieneCita == true AND tipoServicio IN serviciosDirectos` | Cola consultorio directo |
| RN-04 | Paciente prioritario → frente de cola | `esPrioritario == true` | Insertar al inicio de cola correspondiente |
| RN-05 | Turno duplicado (mismo doc en <4h) | `doc en DB con turno activo` | Mostrar turno existente, no generar nuevo |
| RN-06 | Sistema cerrado | `horaActual > horaCierre OR diaNoHabil` | Bloquear formulario con mensaje |
| RN-07 | Límite diario alcanzado | `totalTurnosDia >= limiteConfiguracion` | Bloquear y mostrar mensaje |
| RN-08 | Paciente ausente → no show | `turno en LLAMADO > tiempoMaxEspera` | Cambiar estado a NO_SHOW |
| RN-09 | Reasignación entre módulos | `funcionario reasigna` | Turno pasa a cola del módulo destino con prioridad |
| RN-10 | Devolución de consultorio | `consultorio devuelve` | Turno vuelve a cola admisiones con flag y observación |

## C2. Reglas de Módulos de Admisiones

- Existen exactamente 3 módulos simultáneos (configurables a N módulos en futuras fases).
- Cada módulo puede estar en estado: `ACTIVO`, `PAUSADO`, `CERRADO`.
- Un módulo PAUSADO no recibe nuevos llamados automáticos, pero puede recibir asignaciones manuales.
- El sistema puede asignar automáticamente (round-robin o menor carga) o el funcionario elige.
- Cada módulo atiende una sola persona a la vez.
- Si todos los módulos están pausados, los turnos se acumulan en la cola general.

## C3. Reglas de Consultorios

- Cada consultorio tiene: código, nombre, especialidad, profesional asignado, estado.
- Un consultorio solo ve los turnos que le fueron derivados o que pertenecen a su especialidad configurada.
- Un consultorio puede devolver a admisiones con obligatoriedad de escribir observación.
- Un consultorio puede derivar a otro consultorio con selección del destino.
- El médico solo puede marcar "completado" si el turno está en estado `EN_CONSULTA`.

## C4. Reglas de Prioridad

Orden de prioridad en cola (de mayor a menor):

1. Turno prioritario (adulto mayor ≥60 / materna / discapacidad) marcado en formulario
2. Triage administrativo (marcado manualmente por admisiones)
3. Turno devuelto desde consultorio (ya esperó una vez)
4. FIFO estándar (orden de llegada)

## C5. Reglas de Prefijos de Turno

| Tipo de Cola | Prefijo | Ejemplo |
|-------------|---------|---------|
| Admisiones estándar | A | A-001 |
| Admisiones prioritario | PA | PA-001 |
| Consultorio directo estándar | C | C-001 |
| Consultorio directo prioritario | PC | PC-001 |

Los prefijos son configurables por sede. El contador reinicia a 001 cada día a medianoche.

## C6. Tiempo Estimado de Atención

- El sistema calcula tiempo estimado usando: `(posición en cola) × (tiempo promedio de atención por módulo/consultorio en el día actual)`.
- Si no hay datos del día, usa el promedio histórico de los últimos 30 días.
- Se actualiza en tiempo real conforme avanzan los turnos.
- Se muestra al paciente como: "Tiempo estimado: aproximadamente 25 minutos".

## C7. Reglas de Privacidad (Habeas Data — Ley 1581 de 2012)

- El consentimiento explícito es obligatorio antes de crear el turno.
- Los datos personales del paciente no se muestran en la pantalla TV (solo turno + destino).
- En el panel de admisiones, los datos se muestran solo al funcionario con el turno activo.
- Los datos de turno se almacenan con cifrado en tránsito (HTTPS/TLS 1.3) y en reposo.
- Los datos de contacto no se recolectan en el MVP (no se pide teléfono ni email en la pantalla pública).
- La auditoría de acciones queda registrada con usuario + timestamp + IP.
- Los logs de turnos se conservan por 5 años (estándar sector salud Colombia).
- El administrador puede gestionar solicitudes de supresión de datos excepcionales.

---

# D. MAPA DE DASHBOARDS

## D1. Resumen de interfaces

```
┌─────────────────────────────────────────────────────────────────────┐
│                    SISTEMA FILA DIGITAL                              │
├──────────────┬──────────────┬──────────────┬────────────────────────┤
│  PACIENTE    │  ADMISIONES  │  CONSULTORIO │    PANTALLA TV         │
│  (móvil)     │  (desktop/   │  (desktop/   │    (TV/tablet/URL)     │
│              │   tablet)    │   tablet)    │                        │
├──────────────┼──────────────┼──────────────┼────────────────────────┤
│ Escanea QR   │ Cola general │ Lista        │ Turnos llamados        │
│ Formulario   │ Por módulo   │ pendientes   │ Módulo/consultorio     │
│ Turno        │ Llamar sig.  │ Llamar       │ Hora actual            │
│ Estado live  │ Derivar      │ Iniciar      │ Logo sede              │
│ Instrucciones│ KPIs del día │ Completar    │ Animación visual       │
│              │ Alertas      │ Devolver     │                        │
├──────────────┼──────────────┼──────────────┼────────────────────────┤
│ NO requiere  │ Requiere     │ Requiere     │ NO requiere login       │
│ login        │ login        │ login        │ URL con token seguro   │
│ Solo celular │ Rol:         │ Rol:         │ Solo lectura           │
│ responsive   │ admisiones   │ consultorio  │ Auto-refresca          │
└──────────────┴──────────────┴──────────────┴────────────────────────┘
```

## D2. Flujo de datos entre interfaces

```
[Paciente llena formulario]
         │
         ▼
[Backend genera turno] ──────────────────────────────────────┐
         │                                                    │
         ▼                                                    ▼
[Admisiones ve turno en cola]              [TV muestra cuando se llama]
         │
         ▼
[Admisiones deriva a consultorio]
         │
         ▼
[Consultorio ve turno en su lista]
         │
         ▼
[Consultorio llama → TV actualiza]
         │
         ▼
[Consultorio completa → turno cerrado]
         │
         ▼
[Paciente ve "turno completado" en su celular]
```

---

# E. HISTORIAS DE USUARIO POR ROL

## E1. Paciente

| ID | Historia | Criterios de Aceptación |
|----|----------|------------------------|
| US-P01 | Como paciente, quiero escanear el QR y ver el formulario en mi celular sin descargar ninguna app | El QR abre el navegador directamente. Funciona en iOS y Android. Sin redirección a tienda. |
| US-P02 | Como paciente, quiero saber con claridad a dónde debo ir después de registrarme | Pantalla de confirmación dice: "Dirígete a sala de espera — te llamaremos por turno A-007" |
| US-P03 | Como paciente, quiero ver el estado de mi turno en mi celular sin hacer nada | El estado se actualiza solo. No requiere recargar la página. |
| US-P04 | Como paciente prioritario (adulto mayor), quiero que el sistema reconozca mi condición sin tener que explicarla | El formulario tiene opción "Adulto mayor (más de 60 años)" y el turno es marcado como prioritario. |
| US-P05 | Como paciente, quiero poder cancelar mi turno si ya no voy a esperar | Botón "Cancelar turno" visible en la pantalla de estado, con confirmación. Solo disponible si el turno no ha sido llamado. |
| US-P06 | Como paciente, quiero entender el tiempo estimado de espera | El turno muestra: "Tiempo estimado: ~20 minutos" y se actualiza. |

## E2. Funcionario de Admisiones

| ID | Historia | Criterios de Aceptación |
|----|----------|------------------------|
| US-A01 | Como funcionario de admisiones, quiero ver todos los turnos pendientes en tiempo real | La cola se actualiza sin recargar. Nuevos turnos aparecen automáticamente con animación. |
| US-A02 | Como funcionario, quiero llamar al siguiente paciente con un solo clic | Botón "Llamar siguiente" en mi módulo. La TV muestra el llamado inmediatamente. |
| US-A03 | Como funcionario, quiero poder pausar mi módulo si necesito salir | Botón "Pausar módulo". Los turnos no se asignan a este módulo mientras esté pausado. |
| US-A04 | Como funcionario, quiero ver alertas de pacientes que llevan mucho tiempo esperando | Pacientes con >20 min en cola aparecen con indicador visual (color naranja/rojo). |
| US-A05 | Como funcionario, quiero derivar un paciente al consultorio correcto | Después de registrar, selecciono consultorio/especialidad y presiono "Derivar". |
| US-A06 | Como funcionario, quiero poder reasignar un turno a otro módulo | Desde el turno, opción "Reasignar" con selección de módulo destino y campo de observación. |
| US-A07 | Como funcionario, quiero ver los KPIs del día sin tener que calcularlos | Panel KPI siempre visible: turnos atendidos, tiempo promedio, pendientes actuales. |

## E3. Médico / Consultorio

| ID | Historia | Criterios de Aceptación |
|----|----------|------------------------|
| US-C01 | Como médico, quiero ver solo los pacientes que me corresponden a mí o a mi especialidad | La lista filtra automáticamente por consultorio asignado al login. |
| US-C02 | Como médico, quiero llamar al siguiente paciente con un clic | Botón "Llamar siguiente". La TV muestra el llamado. El turno pasa a LLAMADO_A_CONSULTORIO. |
| US-C03 | Como médico, quiero marcar cuando el paciente entró y cuando terminé | Botones "Llegó / Iniciar" y "Completar" con registro de timestamp automático. |
| US-C04 | Como médico, quiero devolver un paciente a admisiones si le falta documentación | Botón "Devolver a admisiones" con campo obligatorio de observación. |
| US-C05 | Como médico, quiero ver cuánto tiempo llevo atendiendo cada paciente | Cronómetro visible desde que presioné "Iniciar" hasta que presiono "Completar". |

## E4. Coordinador de Sede

| ID | Historia | Criterios de Aceptación |
|----|----------|------------------------|
| US-CS01 | Como coordinador, quiero ver en tiempo real el estado de todos los módulos y consultorios | Vista global del día: turno por turno, módulo por módulo. |
| US-CS02 | Como coordinador, quiero configurar el horario de atención del día | Módulo de configuración: hora inicio, hora fin, activar/desactivar días. |
| US-CS03 | Como coordinador, quiero cerrar el sistema manualmente antes del horario si es necesario | Botón "Cerrar sistema hoy" con confirmación y mensaje personalizable para el QR. |
| US-CS04 | Como coordinador, quiero ver reportes de tiempos de atención por día | Vista de histórico: tiempo promedio por módulo, por consultorio, por tipo de servicio. |

## E5. Superadmin

| ID | Historia | Criterios de Aceptación |
|----|----------|------------------------|
| US-SA01 | Como superadmin, quiero crear y configurar múltiples sedes | CRUD de sedes con nombre, dirección, horarios, módulos, consultorios y QR asociado. |
| US-SA02 | Como superadmin, quiero gestionar usuarios y roles por sede | CRUD de usuarios con asignación de rol y sede. Un usuario puede tener rol en varias sedes. |
| US-SA03 | Como superadmin, quiero ver el log de auditoría completo | Tabla de auditoría: usuario, acción, entidad afectada, timestamp, IP, resultado. |

---

# F. ARQUITECTURA TÉCNICA RECOMENDADA

## F1. Stack tecnológico propuesto

### Frontend

| Componente | Tecnología | Justificación |
|-----------|------------|---------------|
| Framework principal | Next.js 14 (App Router) | SSR para SEO, RSC para rendimiento, routing file-based, excelente para PWA |
| UI components | Tailwind CSS + shadcn/ui | Componentes accesibles, design system coherente, sin sobreingeniería |
| Estado cliente | Zustand | Liviano, suficiente para el alcance del MVP |
| Tiempo real cliente | Socket.IO client | Reconexión automática, fallback a long-polling |
| Formularios | React Hook Form + Zod | Validación declarativa, tipado estricto |
| QR Generator | qrcode.js (static) / API backend (dynamic) | QR estático = imagen pre-generada; dinámico = endpoint con token de sesión de día |

### Backend

| Componente | Tecnología | Justificación |
|-----------|------------|---------------|
| Runtime | Node.js 20 LTS | Madurez, soporte long-term, excelente para I/O intensivo |
| Framework API | Fastify (con plugins de schema validation) | Más rápido que Express, validación integrada con JSON Schema, ideal para APIs de salud |
| Tiempo real servidor | Socket.IO | Salas por sede, por módulo, por consultorio; broadcast selectivo |
| ORM | Prisma | Type-safe, migraciones, excelente DX, compatible con PostgreSQL |
| Cola de tareas | BullMQ (sobre Redis) | Manejo de eventos asincrónicos: no-show timer, notificaciones futuras |
| Autenticación | JWT (access token 15min + refresh token 7d) | Sin estado en servidor, compatible con múltiples sedes |
| Validación datos | Zod (compartida entre frontend y backend) | Fuente de verdad única de esquemas |

### Base de Datos

| Componente | Tecnología | Justificación |
|-----------|------------|---------------|
| Base de datos principal | PostgreSQL 16 | ACID compliance, JSON nativo para campos flexibles, maduro para datos de salud |
| Caché / Pub-Sub / Cola | Redis 7 | WebSocket state, BullMQ, sesiones TV, rate limiting |
| Auditoría | Tabla PostgreSQL dedicada `audit_logs` | Queries directas sin dependencia de servicios externos |

### Infraestructura

| Componente | Tecnología | Justificación |
|-----------|------------|---------------|
| Hosting frontend | Vercel (o Netlify) | Deploy automático, edge network, escala sin configuración |
| Hosting backend | Railway o Render (o AWS ECS en producción) | PaaS con soporte nativo Node.js, fácil de escalar verticalmente |
| Base de datos | Supabase (PostgreSQL managed) o AWS RDS | Backups automáticos, réplicas, SSL por defecto |
| Redis | Upstash (serverless) o Railway Redis | Gratis en rango de uso moderado, latencia baja |
| CDN / Storage | Cloudflare (para assets estáticos) | Caché de QR images y assets |
| Dominio y SSL | Cloudflare + certificado automático | HTTPS obligatorio en toda la plataforma |

### Seguridad y Observabilidad

| Componente | Tecnología | Justificación |
|-----------|------------|---------------|
| Logs | Pino (logger de Fastify) → Logtail / Grafana Loki | Logs estructurados, alertas |
| Métricas | Prometheus + Grafana (o Datadog) | Latencia, eventos por segundo, errores |
| Trazas | OpenTelemetry | Tracing distribuido entre frontend y backend |
| Errores | Sentry | Captura de errores en tiempo real, frontend + backend |
| Rate limiting | Fastify rate-limit + Redis | Protección del endpoint de creación de turnos |
| Secrets | Variables de entorno + Doppler (o AWS Secrets Manager) | Sin secrets en código |

## F2. Diagrama de arquitectura

```
┌───────────────────────────────────────────────────────────────────┐
│                        INTERNET / CDN                             │
├──────────┬──────────────┬────────────────────┬────────────────────┤
│  Celular │  PC Admin    │  PC Consultorio    │  Smart TV          │
│  Paciente│  (Chrome)    │  (Chrome)          │  (Chrome/Browser)  │
├──────────┴──────────────┴────────────────────┴────────────────────┤
│                    Next.js Frontend (Vercel)                       │
│  /paciente   /admisiones   /consultorio   /tv/[token]             │
├───────────────────────────────────────────────────────────────────┤
│              HTTPS + WSS (WebSocket Seguro)                        │
├───────────────────────────────────────────────────────────────────┤
│                    Fastify Backend API                             │
│                    + Socket.IO Server                             │
│   REST API: /api/turnos, /api/modulos, /api/config                │
│   WebSocket rooms: sede:[id], modulo:[id], consultorio:[id]       │
├───────────────────────────────────────────────────────────────────┤
│                                                                   │
│  ┌──────────────────┐          ┌──────────────┐                   │
│  │  PostgreSQL       │          │   Redis       │                   │
│  │  (datos principales)│        │  (pub-sub,   │                   │
│  │  - turnos        │          │   BullMQ,    │                   │
│  │  - usuarios      │          │   sesiones)  │                   │
│  │  - audit_logs    │          └──────────────┘                   │
│  └──────────────────┘                                             │
└───────────────────────────────────────────────────────────────────┘
```

## F3. Manejo de caída parcial de internet

- El formulario del paciente funciona con `service worker` en modo offline básico (muestra mensaje: "Sin conexión. Tu turno se guardará cuando vuelva la conexión").
- Las colas en el backend mantienen el estado en Redis; un reconexión de WebSocket recupera el estado actual automáticamente.
- El TV reconecta automáticamente con `socket.io` `reconnection: true` y muestra último estado conocido.
- Los datos del formulario del paciente se guardan en `localStorage` del celular hasta confirmación del servidor.
- Todos los endpoints críticos tienen retry logic con exponential backoff.

## F4. Escalabilidad multi-sede

- Cada sede tiene su propio `sedeId` en todas las entidades.
- Las salas WebSocket son prefijadas por sede: `sede:abc123:admisiones`.
- El QR por sede contiene el `sedeId` en la URL.
- Un usuario puede tener permisos en múltiples sedes (tabla `usuario_sede_rol`).
- Para escalar a múltiples sedes simultáneas: Redis actúa como adaptador de Socket.IO para múltiples instancias del backend (Socket.IO Redis Adapter).

---

# G. MODELO DE DATOS PROPUESTO

## G1. Entidades y atributos clave

### `sedes`
```
id                UUID PRIMARY KEY
nombre            VARCHAR(100) NOT NULL
direccion         TEXT
ciudad            VARCHAR(100)
configuracion     JSONB           -- horarios, límites, prefijos, QR config
activo            BOOLEAN DEFAULT true
creado_en         TIMESTAMP DEFAULT NOW()
actualizado_en    TIMESTAMP
```

### `usuarios`
```
id                UUID PRIMARY KEY
nombre            VARCHAR(100) NOT NULL
email             VARCHAR(150) UNIQUE NOT NULL
password_hash     TEXT NOT NULL
activo            BOOLEAN DEFAULT true
creado_en         TIMESTAMP DEFAULT NOW()
ultimo_login      TIMESTAMP
```

### `roles`
```
id                UUID PRIMARY KEY
nombre            VARCHAR(50) NOT NULL   -- PACIENTE, ADMISIONES, CONSULTORIO, COORDINADOR, SUPERADMIN
descripcion       TEXT
permisos          JSONB                  -- array de permisos granulares
```

### `usuario_sede_rol`
```
id                UUID PRIMARY KEY
usuario_id        UUID FK → usuarios.id
sede_id           UUID FK → sedes.id
rol_id            UUID FK → roles.id
activo            BOOLEAN DEFAULT true
UNIQUE (usuario_id, sede_id, rol_id)
```

### `modulos_admision`
```
id                UUID PRIMARY KEY
sede_id           UUID FK → sedes.id
numero            INTEGER NOT NULL       -- 1, 2, 3
nombre            VARCHAR(50)            -- "Módulo 1", "Ventanilla A"
usuario_asignado  UUID FK → usuarios.id  -- funcionario actual (nullable)
estado            ENUM('ACTIVO','PAUSADO','CERRADO')
creado_en         TIMESTAMP
```

### `consultorios`
```
id                UUID PRIMARY KEY
sede_id           UUID FK → sedes.id
codigo            VARCHAR(20)            -- "C01", "C02"
nombre            VARCHAR(100)
especialidad      VARCHAR(100)
profesional       VARCHAR(100)
usuario_asignado  UUID FK → usuarios.id
estado            ENUM('ACTIVO','PAUSADO','CERRADO')
acepta_directo    BOOLEAN DEFAULT false  -- si puede recibir sin pasar por admisiones
```

### `pacientes`
```
id                UUID PRIMARY KEY
tipo_documento    VARCHAR(5)
numero_documento  VARCHAR(20) NOT NULL
nombre_completo   VARCHAR(100) NOT NULL
fecha_nacimiento  DATE
es_prioritario    BOOLEAN DEFAULT false
tipo_prioridad    VARCHAR(30)            -- ADULTO_MAYOR, MATERNA, DISCAPACIDAD, NINGUNO
consentimiento    BOOLEAN NOT NULL       -- HABEAS DATA, obligatorio = true
consentimiento_ts TIMESTAMP             -- momento del consentimiento
creado_en         TIMESTAMP
UNIQUE (tipo_documento, numero_documento)
```

### `turnos`
```
id                UUID PRIMARY KEY
sede_id           UUID FK → sedes.id
paciente_id       UUID FK → pacientes.id
codigo_turno      VARCHAR(10) NOT NULL   -- "A-001", "PC-003"
tipo_cola         ENUM('ADMISIONES','CONSULTORIO_DIRECTO')
tipo_servicio     VARCHAR(50)
tiene_cita        BOOLEAN
numero_cita       VARCHAR(30)
estado            ENUM(ver sección H)
es_prioritario    BOOLEAN DEFAULT false
prioridad_tipo    VARCHAR(30)
modulo_id         UUID FK → modulos_admision.id (nullable)
consultorio_id    UUID FK → consultorios.id (nullable)
tiempo_estimado   INTEGER               -- minutos
observaciones     TEXT
fecha_turno       DATE NOT NULL
creado_en         TIMESTAMP DEFAULT NOW()
actualizado_en    TIMESTAMP
```

### `eventos_turno`
```
id                UUID PRIMARY KEY
turno_id          UUID FK → turnos.id
estado_anterior   VARCHAR(30)
estado_nuevo      VARCHAR(30)
usuario_id        UUID FK → usuarios.id (nullable — puede ser sistema)
fuente            VARCHAR(20)           -- SISTEMA, ADMISIONES, CONSULTORIO, PACIENTE
observacion       TEXT
timestamp         TIMESTAMP DEFAULT NOW()
```
*Esta tabla es la fuente de verdad para auditoría y reportes de tiempo por etapa.*

### `configuraciones_sede`
```
id                UUID PRIMARY KEY
sede_id           UUID FK → sedes.id
clave             VARCHAR(100) NOT NULL  -- "horario_apertura", "limite_turnos", etc.
valor             TEXT NOT NULL
tipo              VARCHAR(20)            -- STRING, INTEGER, JSON, BOOLEAN
actualizado_por   UUID FK → usuarios.id
actualizado_en    TIMESTAMP
UNIQUE (sede_id, clave)
```

### `sesiones_tv`
```
id                UUID PRIMARY KEY
sede_id           UUID FK → sedes.id
token             VARCHAR(64) UNIQUE NOT NULL  -- token seguro para URL pública
activo            BOOLEAN DEFAULT true
creado_en         TIMESTAMP
expira_en         TIMESTAMP             -- opcional: expiración del token TV
ultimo_ping       TIMESTAMP             -- para detectar pantallas desconectadas
```

### `audit_logs`
```
id                UUID PRIMARY KEY
usuario_id        UUID FK → usuarios.id (nullable)
sede_id           UUID FK → sedes.id (nullable)
accion            VARCHAR(100)          -- "TURNO_CREADO", "TURNO_DERIVADO", etc.
entidad           VARCHAR(50)           -- "turno", "usuario", "modulo"
entidad_id        UUID
datos_antes       JSONB
datos_despues     JSONB
ip_origen         INET
user_agent        TEXT
timestamp         TIMESTAMP DEFAULT NOW()
```

## G2. Diagrama de relaciones (texto)

```
sedes ──┬── modulos_admision
        ├── consultorios
        ├── turnos
        ├── configuraciones_sede
        └── sesiones_tv

usuarios ──── usuario_sede_rol ──── roles

turnos ──┬── pacientes
         ├── modulos_admision (asignación actual)
         ├── consultorios (asignación actual)
         └── eventos_turno (historial completo)
```

---

# H. ESTADOS DEL TURNO Y DIAGRAMA DE TRANSICIÓN

## H1. Tabla de estados

| Estado | Código | Descripción | ¿Quién lo cambia? |
|--------|--------|-------------|-------------------|
| En espera | `EN_ESPERA` | Turno generado, paciente esperando | Sistema (automático al crear) |
| Llamado | `LLAMADO` | Admisiones llamó al turno | Admisiones |
| Llegó a módulo | `LLEGO_MODULO` | Paciente se presentó en módulo | Admisiones |
| En admisiones | `EN_ADMISIONES` | Siendo atendido en módulo | Admisiones |
| Registrado | `REGISTRADO` | Validación y registro completados | Admisiones |
| Derivado a consultorio | `DERIVADO_CONSULTORIO` | Enviado a cola de consultorio | Admisiones |
| Llamado a consultorio | `LLAMADO_CONSULTORIO` | Consultorio llamó al turno | Consultorio |
| Llegó a consultorio | `LLEGO_CONSULTORIO` | Paciente se presentó en consultorio | Consultorio |
| En consulta | `EN_CONSULTA` | Siendo atendido en consultorio | Consultorio |
| Completado | `COMPLETADO` | Atención finalizada | Consultorio |
| Devuelto a admisiones | `DEVUELTO_ADMISIONES` | Consultorio lo devolvió | Consultorio |
| Cancelado | `CANCELADO` | Cancelado manualmente | Paciente / Admisiones / Sistema |
| No show | `NO_SHOW` | No se presentó tras ser llamado | Sistema automático / Admisiones |

## H2. Diagrama de transición de estados

```
                    ┌─────────────────────────────┐
                    │                             │
         [SISTEMA]  │                             │ [PACIENTE/ADMISIONES]
                    ▼                             │
              EN_ESPERA ──────────────────────► CANCELADO
                    │
              [ADMISIONES]
                    │
                    ▼
               LLAMADO ──────────────────────► NO_SHOW
                    │               [SISTEMA auto / ADMISIONES]
              [ADMISIONES]
                    │
                    ▼
            LLEGO_MODULO
                    │
              [ADMISIONES]
                    │
                    ▼
           EN_ADMISIONES
                    │
              [ADMISIONES]
                    │
                    ▼
            REGISTRADO
                    │
              [ADMISIONES]
                    │
                    ▼
      DERIVADO_CONSULTORIO ◄──────── DEVUELTO_ADMISIONES
                    │                       ▲
           [CONSULTORIO]                    │ [CONSULTORIO]
                    │                       │
                    ▼                       │
      LLAMADO_CONSULTORIO ──────────► NO_SHOW
                    │               [SISTEMA auto]
           [CONSULTORIO]
                    │
                    ▼
      LLEGO_CONSULTORIO
                    │
           [CONSULTORIO]
                    │
                    ▼
          EN_CONSULTA ───────────────► DEVUELTO_ADMISIONES
                    │                       (↑ regresa al flujo de admisiones)
           [CONSULTORIO]
                    │
                    ▼
          COMPLETADO ✓

─────────────────────────────────────────────
FLUJO DIRECTO A CONSULTORIO (sin admisiones):

EN_ESPERA ──► LLAMADO_CONSULTORIO ──► LLEGO_CONSULTORIO ──► EN_CONSULTA ──► COMPLETADO
                                                                  │
                                                                  └──► DEVUELTO_ADMISIONES
```

---

# I. WIREFRAMES TEXTUALES DE CADA DASHBOARD

## I1. Dashboard Paciente QR (Móvil)

### Pantalla 1: Inicio (branding)
```
┌────────────────────────────────┐
│  [Logo Famisanar — centrado]   │
│                                │
│   Sede: [Nombre de la sede]    │
│                                │
│  Bienvenido/a. Aquí puede      │
│  registrar su turno de atención│
│                                │
│  ┌──────────────────────────┐  │
│  │   SOLICITAR MI TURNO     │  │
│  │   [botón azul grande]    │  │
│  └──────────────────────────┘  │
│                                │
│  Horario de atención:          │
│  Lunes a viernes 7:00 - 17:00  │
│                                │
│  ⚠️ Solo escanee el QR una vez │
│  si ya tiene un turno activo   │
└────────────────────────────────┘
```

### Pantalla 2: Formulario de registro
```
┌────────────────────────────────┐
│  ← Volver                      │
│  Paso 1 de 3                   │
│  ─────────────────────────     │
│                                │
│  Tipo de documento *           │
│  ┌──────────────────────────┐  │
│  │ Cédula de ciudadanía ▾   │  │
│  └──────────────────────────┘  │
│                                │
│  Número de documento *         │
│  ┌──────────────────────────┐  │
│  │ [campo numérico]         │  │
│  └──────────────────────────┘  │
│                                │
│  Nombre completo *             │
│  ┌──────────────────────────┐  │
│  │ [campo texto]            │  │
│  └──────────────────────────┘  │
│                                │
│  Fecha de nacimiento *         │
│  ┌──────────────────────────┐  │
│  │ DD / MM / AAAA           │  │
│  └──────────────────────────┘  │
│                                │
│  ┌──────────────────────────┐  │
│  │      CONTINUAR →         │  │
│  └──────────────────────────┘  │
└────────────────────────────────┘
```

### Pantalla 3: Tipo de servicio y cita
```
┌────────────────────────────────┐
│  ← Volver                      │
│  Paso 2 de 3                   │
│  ─────────────────────────     │
│                                │
│  ¿Para qué servicio viene? *   │
│  ○ Consulta externa programada │
│  ○ Laboratorio clínico         │
│  ○ Imágenes diagnósticas       │
│  ○ Medicina general            │
│  ○ Especialistas               │
│  ○ Trámites administrativos    │
│  ○ Otro                        │
│                                │
│  ¿Tiene cita programada? *     │
│  ● Sí    ○ No                  │
│                                │
│  Número de cita (si tiene) *   │
│  ┌──────────────────────────┐  │
│  │ [campo alfanumérico]     │  │
│  └──────────────────────────┘  │
│                                │
│  ¿Es usted paciente prioritario│
│  (adulto mayor, materna,       │
│  persona con discapacidad)?    │
│  ● No   ○ Sí → ¿Cuál?         │
│                                │
│  ┌──────────────────────────┐  │
│  │      CONTINUAR →         │  │
│  └──────────────────────────┘  │
└────────────────────────────────┘
```

### Pantalla 4: Consentimiento
```
┌────────────────────────────────┐
│  ← Volver                      │
│  Paso 3 de 3                   │
│  ─────────────────────────     │
│                                │
│  Autorización de tratamiento   │
│  de datos personales           │
│                                │
│  Sus datos serán usados        │
│  únicamente para gestionar     │
│  su atención médica en         │
│  Famisanar, de acuerdo con     │
│  la Ley 1581 de 2012.          │
│                                │
│  ┌────────────────────────┐    │
│  │  Ver política completa │    │
│  └────────────────────────┘    │
│                                │
│  ☐ Acepto el tratamiento de    │
│    mis datos personales *      │
│                                │
│  ┌──────────────────────────┐  │
│  │   OBTENER MI TURNO ✓     │  │
│  │   [botón verde grande]   │  │
│  └──────────────────────────┘  │
└────────────────────────────────┘
```

### Pantalla 5: Confirmación de turno
```
┌────────────────────────────────┐
│  [Logo Famisanar]              │
│                                │
│  ✅ ¡Su turno fue registrado!   │
│                                │
│  ┌──────────────────────────┐  │
│  │                          │  │
│  │       TURNO               │  │
│  │                          │  │
│  │         A-007            │  │
│  │      [texto grande]      │  │
│  │                          │  │
│  └──────────────────────────┘  │
│                                │
│  Diríjase a:                   │
│  📍 SALA DE ESPERA             │
│  Lo llamaremos por este turno  │
│                                │
│  ⏱ Tiempo estimado: ~20 min    │
│                                │
│  Estado actual:                │
│  🟡 En espera                  │
│                                │
│  Personas antes que usted: 3   │
│                                │
│  ──────────────────────────    │
│  [actualiza automáticamente]   │
│                                │
│  ┌──────────────────────────┐  │
│  │    Cancelar mi turno     │  │
│  │    [botón gris pequeño]  │  │
│  └──────────────────────────┘  │
└────────────────────────────────┘
```

### Pantalla 6: Turno llamado
```
┌────────────────────────────────┐
│  [Logo Famisanar]              │
│                                │
│  📢 ¡ES SU TURNO!              │
│                                │
│  ┌──────────────────────────┐  │
│  │         A-007            │  │
│  └──────────────────────────┘  │
│                                │
│  Por favor diríjase a:         │
│                                │
│  🏥 MÓDULO 2                   │
│  [texto grande y destacado]    │
│                                │
│  Si no puede ir en este        │
│  momento, avise en recepción.  │
│                                │
│  Estado: 🔴 Llamado            │
└────────────────────────────────┘
```

---

## I2. Dashboard Admisiones (Desktop/Tablet)

```
┌─────────────────────────────────────────────────────────────────────┐
│ [Logo Famisanar]  ADMISIONES — Sede [Nombre]          [Usuario: J.  │
│                                                        López] [Salir]│
├──────────┬──────────────────────────────────────────────────────────┤
│  KPIs    │ Atendidos hoy: 47 │ En espera: 8 │ T. promedio: 8 min   │
│  del día │ No shows: 3 │ Derivados: 44 │ ⚠️ Esperas >20min: 2       │
├──────────┴──────────────────────────────────────────────────────────┤
│                                                                      │
│  ┌────────────────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │    COLA GENERAL (8)    │  │  MÓDULO 1    │  │  MÓDULO 2    │    │
│  │    [filtro: Todos/     │  │  J. López    │  │  M. Torres   │    │
│  │     Prioritario/Directo│  │  ● ACTIVO    │  │  ● ACTIVO    │    │
│  │     /Devuelto]         │  │              │  │              │    │
│  │ ─────────────────────  │  │  Atendiendo: │  │  Atendiendo: │    │
│  │ PA-002 ⭐ PRIOR. 14min  │  │  A-010       │  │  A-009       │    │
│  │  García, Luis A.       │  │  García, M.  │  │  Roa, P.     │    │
│  │  Materna | Con cita    │  │  [14:32 →]   │  │  [14:28 →]   │    │
│  │  [Llamar] [Ver]        │  │              │  │              │    │
│  │ ─────────────────────  │  │  [Llegó]     │  │  ✓ Llegó     │    │
│  │ A-011   🔁 DEVUELTO    │  │  [Registrar] │  │  [Registrar] │    │
│  │  obs: Falta autorización│  │  [Derivar →] │  │  [Derivar →] │    │
│  │  [Llamar] [Ver]        │  │  [Reasignar] │  │  [Reasignar] │    │
│  │ ─────────────────────  │  │  [Cancelar]  │  │  [Cancelar]  │    │
│  │ A-012   19min          │  │              │  │              │    │
│  │  Mora, Carlos          │  │  [Llamar sig]│  │  [Llamar sig]│    │
│  │  Medicina Gral | S/cita│  │  [Pausar mod]│  │  [Pausar mod]│    │
│  │  [Llamar] [Ver]        │  └──────────────┘  └──────────────┘    │
│  │ ─────────────────────  │                                         │
│  │ A-013   11min          │  ┌──────────────┐                       │
│  │  [...]                 │  │  MÓDULO 3    │                       │
│  │                        │  │  Sin asignar │                       │
│  └────────────────────────┘  │  ● ACTIVO    │                       │
│                               │  (Libre)     │                       │
│  [Llamar turno específico]    │  [Llamar sig]│                       │
│  [Buscar por documento]       │  [Pausar mod]│                       │
│                               └──────────────┘                       │
├──────────────────────────────────────────────────────────────────────┤
│  HISTORIAL RECIENTE: A-010 → Derivado C01 14:41 | A-008 → Completado│
└──────────────────────────────────────────────────────────────────────┘
```

**Panel de derivación (modal):**
```
┌────────────────────────────────────────┐
│  Derivar turno A-012 — Mora, Carlos    │
│                                        │
│  Seleccione consultorio / especialidad:│
│  ○ C01 — Medicina General — Dr. Pérez  │
│  ○ C02 — Laboratorio — Aux. Ruíz       │
│  ● C03 — Medicina Gral — Dra. Vargas   │
│                                        │
│  Observaciones:                        │
│  ┌──────────────────────────────────┐  │
│  │ [campo texto]                    │  │
│  └──────────────────────────────────┘  │
│                                        │
│  [Cancelar]         [✓ Derivar ahora] │
└────────────────────────────────────────┘
```

---

## I3. Dashboard Consultorios (Desktop/Tablet)

```
┌─────────────────────────────────────────────────────────────────────┐
│ [Logo]  CONSULTORIO C01 — Medicina General          Dra. Vargas     │
│         Sede [Nombre] — [Hora: 14:45]               [Salir]         │
├─────────────────────────────────────────────────────────────────────┤
│  Pendientes: 5 │ Atendidos hoy: 12 │ T. promedio consulta: 15 min  │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │  ATENDIENDO AHORA                                              │ │
│  │  Turno: A-009   Roa, Patricia   Consulta programada           │ │
│  │  Inicio: 14:30   ⏱ Duración actual: 15 min                    │ │
│  │                                                                │ │
│  │  [✓ COMPLETAR ATENCIÓN]   [↩ Devolver a Admisiones]           │ │
│  │  [→ Derivar a otro consultorio]   [📝 Agregar observación]    │ │
│  └────────────────────────────────────────────────────────────────┘ │
│                                                                      │
│  PACIENTES PENDIENTES (5)                        [Filtro ▾]         │
│  ──────────────────────────────────────────────────────────────      │
│  #   Turno   Nombre           Servicio        Espera   Estado       │
│  1   A-011   ⭐ García, L.    Cons. externa   22 min   ⚠️ Espera larga│
│  2   C-003   Sánchez, B.     Cons. directa    8 min   En espera    │
│  3   A-014   Torres, M.      Cons. externa    5 min   En espera    │
│  4   A-015   Ríos, F.        Medicina Gral.   2 min   En espera    │
│  5   A-016   Pardo, J.       Cons. externa    0 min   Recién llegó │
│  ──────────────────────────────────────────────────────────────      │
│                                                                      │
│  ┌────────────────────────────────┐                                  │
│  │  📢 LLAMAR SIGUIENTE PACIENTE  │  ← llama A-011 (siguiente)      │
│  └────────────────────────────────┘                                  │
└─────────────────────────────────────────────────────────────────────┘
```

**Modal de devolución a admisiones:**
```
┌──────────────────────────────────────────┐
│  Devolver turno A-009 a Admisiones       │
│                                          │
│  Motivo (obligatorio): *                 │
│  ┌──────────────────────────────────┐    │
│  │ Falta autorización médica para   │    │
│  │ procedimiento...                 │    │
│  └──────────────────────────────────┘    │
│                                          │
│  [Cancelar]    [↩ Confirmar devolución] │
└──────────────────────────────────────────┘
```

---

## I4. Pantalla TV (Full-Screen)

```
┌─────────────────────────────────────────────────────────────────────┐
│                                                                      │
│  [Logo Famisanar]                      Jueves 15 de Mayo, 2025      │
│                                                    14:47:32          │
│  ══════════════════════════════════════════════════════════         │
│                                                                      │
│  ┌─────────────────────────────────────────────────────────────┐    │
│  │                                                             │    │
│  │          LLAMANDO AHORA                                     │    │
│  │                                                             │    │
│  │    ██████████████████████████████████████████████████       │    │
│  │    █                                                █       │    │
│  │    █         TURNO   C-003                          █       │    │
│  │    █    [texto muy grande, alta visibilidad]        █       │    │
│  │    █                                                █       │    │
│  │    ██████████████████████████████████████████████████       │    │
│  │                                                             │    │
│  │         Diríjase a: CONSULTORIO 1                          │    │
│  │         [texto grande — blanco sobre azul oscuro]          │    │
│  │                                                             │    │
│  └─────────────────────────────────────────────────────────────┘    │
│                                                                      │
│  ══════════════════════════════════════════════════════════         │
│                                                                      │
│  ÚLTIMOS LLAMADOS:                                                   │
│  ─────────────────────────────────────────────────────────          │
│  A-010   →   MÓDULO 2          14:44                                 │
│  PA-002  →   MÓDULO 1 ⭐       14:42                                 │
│  A-009   →   CONSULTORIO 1    14:30                                  │
│  A-008   →   MÓDULO 3          14:18                                 │
│                                                                      │
│  ══════════════════════════════════════════════════════════         │
│                                                                      │
│  Por favor permanezca en la sala de espera y esté atento al llamado │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

**Notas de diseño TV:**
- Fondo: azul oscuro institucional (`#003366`) o blanco con máximo contraste
- Texto turno actual: mínimo 120px, blanco o amarillo sobre azul
- Texto destino: mínimo 72px
- Historial: mínimo 36px, fondo gris oscuro
- Sin datos personales (no aparece nombre completo — solo iniciales si fuera necesario, aquí no aparece)
- Animación: fade-in suave al cambiar turno + sonido de notificación corto (configurable)
- Reconexión automática si pierde WebSocket

---

# J. BACKLOG MVP POR FASES

## Fase 0 — Configuración inicial (1 semana)

| ID | Tarea | Prioridad |
|----|-------|-----------|
| F0-01 | Setup del repositorio, CI/CD, entornos dev/staging/prod | Alta |
| F0-02 | Base de datos: migraciones iniciales (sedes, usuarios, roles) | Alta |
| F0-03 | Autenticación JWT: login, refresh token, middleware de roles | Alta |
| F0-04 | WebSocket server básico: sala por sede, heartbeat | Alta |
| F0-05 | Configuración de una sede de prueba + usuario superadmin | Alta |

## Fase 1 — Formulario del paciente y generación de turno (2 semanas)

| ID | Tarea | Prioridad |
|----|-------|-----------|
| F1-01 | Formulario móvil: pantallas 1–4 (branding, datos, servicio, consentimiento) | Alta |
| F1-02 | API: `POST /api/turnos` — validación, clasificación, generación de código | Alta |
| F1-03 | Pantalla de confirmación de turno (turno, tiempo estimado, instrucciones) | Alta |
| F1-04 | Pantalla de estado en tiempo real (WebSocket desde celular) | Alta |
| F1-05 | QR estático para sede (imagen imprimible) | Alta |
| F1-06 | Validación: turno duplicado por documento en el día | Media |
| F1-07 | Sistema de prefijos configurables | Media |

## Fase 2 — Dashboard de Admisiones (2 semanas)

| ID | Tarea | Prioridad |
|----|-------|-----------|
| F2-01 | Cola general en tiempo real (WebSocket) | Alta |
| F2-02 | Vista por módulo: módulo 1, 2, 3 | Alta |
| F2-03 | Llamar siguiente / llamar específico | Alta |
| F2-04 | Marcar llegó / en admisiones / registrado | Alta |
| F2-05 | Derivar a consultorio (modal con selección) | Alta |
| F2-06 | Pausar/reactivar módulo | Alta |
| F2-07 | Reasignar turno entre módulos | Media |
| F2-08 | KPIs del día (contadores en tiempo real) | Media |
| F2-09 | Alertas de pacientes con espera prolongada | Media |
| F2-10 | Historial reciente de acciones | Baja |

## Fase 3 — Dashboard de Consultorio (1.5 semanas)

| ID | Tarea | Prioridad |
|----|-------|-----------|
| F3-01 | Lista de pacientes pendientes (filtrada por consultorio login) | Alta |
| F3-02 | Llamar siguiente paciente | Alta |
| F3-03 | Marcar llegó / iniciar / completar | Alta |
| F3-04 | Devolver a admisiones con observación | Alta |
| F3-05 | Cronómetro de atención | Media |
| F3-06 | Derivar a otro consultorio | Media |
| F3-07 | Vista de filtros: por especialidad, profesional | Baja |

## Fase 4 — Pantalla TV (1 semana)

| ID | Tarea | Prioridad |
|----|-------|-----------|
| F4-01 | Vista full-screen: turno actual + historial | Alta |
| F4-02 | URL con token seguro para acceso sin login | Alta |
| F4-03 | Animación de cambio de turno | Media |
| F4-04 | Sonido de notificación (configurable) | Media |
| F4-05 | Reconexión automática de WebSocket | Alta |
| F4-06 | Gestión de tokens TV desde panel admin | Media |

## Fase 5 — Configuración Administrativa y Seguridad (1.5 semanas)

| ID | Tarea | Prioridad |
|----|-------|-----------|
| F5-01 | Módulo de configuración de sede: horarios, límites, prefijos | Alta |
| F5-02 | CRUD de usuarios y asignación de roles | Alta |
| F5-03 | CRUD de módulos y consultorios | Alta |
| F5-04 | Audit log completo de acciones | Alta |
| F5-05 | No-show automático (timer configurable vía BullMQ) | Media |
| F5-06 | Cierre manual del sistema por coordinador | Media |
| F5-07 | Reportes básicos de tiempo de atención | Baja |

## Fase 6 — QA, Piloto y Ajustes (1 semana)

| ID | Tarea | Prioridad |
|----|-------|-----------|
| F6-01 | Testing E2E de los 4 flujos principales | Alta |
| F6-02 | Prueba de carga básica (50 turnos simultáneos) | Alta |
| F6-03 | Prueba con TV real en sede | Alta |
| F6-04 | Capacitación del personal de admisiones | Alta |
| F6-05 | Ajustes post-piloto | Alta |

**Tiempo total estimado MVP:** ~10 semanas con equipo de 2 desarrolladores (full-stack) + 1 diseñador UX part-time.

---

# K. RIESGOS OPERATIVOS Y MITIGACIONES

| ID | Riesgo | Probabilidad | Impacto | Mitigación |
|----|--------|-------------|---------|------------|
| R-01 | Caída de internet en la sede | Media | Alto | Service Worker con cola local; formulario guarda datos hasta reconexión; TV muestra último estado conocido. Procedimiento de contingencia: turno manual en papel con secuencia reservada. |
| R-02 | Paciente sin smartphone o con celular sin datos | Media | Alto | Alternativa: tableta en la entrada operada por un auxiliar para registrar el turno del paciente presencialmente desde el mismo formulario. El flujo es idéntico. |
| R-03 | Paciente que digita datos incorrectos | Alta | Medio | Pantalla de confirmación de datos antes de generar turno. El funcionario de admisiones puede corregir datos en su panel. |
| R-04 | Sobrecarga de la cola en horas pico | Media | Alto | Límite configurable de turnos. Alerta visual cuando se acerca al límite. Coordinador puede ampliar límite en tiempo real. |
| R-05 | TV que pierde conexión sin que nadie lo note | Media | Medio | Heartbeat cada 30s desde el TV al backend; si no responde, coordinador ve indicador "TV desconectada" en su panel. |
| R-06 | Funcionario de admisiones que llama turno por error | Baja | Medio | Confirmación antes de llamar. Historial permite ver quién hizo cada acción. Posibilidad de "re-llamar" un turno. |
| R-07 | Baja adopción del QR por pacientes mayores | Alta | Medio | Auxiliar en entrada ayuda a escanear. La tablet de contingencia es el fallback. Señalización clara con instrucciones gráficas impresas junto al QR. |
| R-08 | Pérdida de datos de un turno | Baja | Alto | PostgreSQL con transacciones ACID. Backup automático diario. Redis solo para estado efímero, la fuente de verdad siempre es PostgreSQL. |
| R-09 | Acceso no autorizado al panel de admisiones | Baja | Alto | JWT con expiración corta (15 min). Sesiones invalidadas al cerrar sesión. Roles estrictos por sede. Auditoría de todos los accesos. |
| R-10 | Rechazo del personal al nuevo sistema | Media | Alto | Capacitación previa. Piloto con 1 módulo antes de activar los 3. Dashboard diseñado para máxima rapidez de uso (menos de 3 clics para las acciones principales). |

---

# L. PROMPT ADICIONAL PARA GENERACIÓN DE CÓDIGO MVP

El siguiente prompt puede usarse con Claude u otro modelo de lenguaje para generar el código del MVP por módulo:

---

```
Eres un desarrollador full-stack senior experto en Node.js, Fastify, 
Prisma, PostgreSQL, Socket.IO y Next.js 14. 

Vas a implementar el MVP de un sistema de gestión de turnos con QR para 
una clínica en Colombia llamado "Fila Digital". 

CONTEXTO: Ya tienes la especificación funcional completa. El sistema tiene 
4 interfaces: paciente (QR móvil), admisiones (desktop), consultorios 
(desktop) y pantalla TV (URL pública con token). El tiempo real usa 
Socket.IO. La base de datos es PostgreSQL con Prisma como ORM.

REGLAS DE GENERACIÓN:
1. Usa TypeScript estricto en todo el proyecto.
2. El backend es Fastify con plugins: @fastify/jwt, @fastify/cors, 
   @fastify/rate-limit, fastify-socket.io.
3. El frontend es Next.js 14 con App Router, Tailwind CSS y shadcn/ui.
4. El schema de Prisma debe incluir las entidades: Sede, Usuario, Rol, 
   UsuarioSedeRol, ModuloAdmision, Consultorio, Paciente, Turno, 
   EventoTurno, ConfiguracionSede, SesionTV, AuditLog.
5. Los estados del turno son: EN_ESPERA, LLAMADO, LLEGO_MODULO, 
   EN_ADMISIONES, REGISTRADO, DERIVADO_CONSULTORIO, LLAMADO_CONSULTORIO, 
   LLEGO_CONSULTORIO, EN_CONSULTA, COMPLETADO, DEVUELTO_ADMISIONES, 
   CANCELADO, NO_SHOW.
6. Cada cambio de estado del turno debe crear un registro en EventoTurno.
7. Los WebSockets usan rooms por sede: sede:{sedeId}.
8. La pantalla TV accede vía /tv/{token} sin login, el token se valida 
   contra la tabla SesionTV.

MÓDULO A GENERAR: [especifica uno de los siguientes]
  - schema.prisma completo
  - API de creación de turno (POST /api/turnos)
  - API de gestión de admisiones (PATCH /api/turnos/:id/estado)
  - WebSocket server con eventos: turno:nuevo, turno:llamado, 
    turno:estado_cambio, modulo:actualizado
  - Formulario del paciente (Next.js, componentes)
  - Dashboard de admisiones (Next.js, componentes)
  - Dashboard de consultorio (Next.js, componentes)
  - Pantalla TV (Next.js, componente full-screen)
  - Middleware de autenticación y autorización por rol
  - Motor de clasificación de turno (reglas de negocio)
  - Timer de no-show (BullMQ job)

Genera el código completo, comentado, sin truncar, con manejo de errores, 
y listo para producción. Sigue las convenciones de naming en español para 
el dominio (turno, sede, módulo) y en inglés para el código (turno → turn 
en variables TypeScript internas).
```

---

*Fin de la especificación v1.0*

---

**Control de versiones:**

| Versión | Fecha | Cambios |
|---------|-------|---------|
| 1.0 | Mayo 2025 | Versión inicial completa |

**Próximos pasos recomendados:**
1. Revisión de esta especificación con el equipo de TI y operaciones de Famisanar
2. Validación de reglas de negocio con el coordinador de la sede piloto
3. Diseño de alta fidelidad (Figma) basado en los wireframes de la sección I
4. Configuración de entorno de desarrollo con stack propuesto
5. Sprint 0: setup de infraestructura y base de datos
