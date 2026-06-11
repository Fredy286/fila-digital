# Fila Digital — Sistema de Gestión de Turnos con QR

**Versión:** 0.1.0 (MVP)  
**Estado:** Desarrollo  
**Cliente:** Famisanar Colombia — Sede Piloto Bucaramanga  

---

## 📋 Tabla de Contenidos

1. [Descripción del Proyecto](#descripción-del-proyecto)
2. [Requisitos del Sistema](#requisitos-del-sistema)
3. [Instalación](#instalación)
4. [Configuración](#configuración)
5. [Ejecución](#ejecución)
6. [Estructura del Proyecto](#estructura-del-proyecto)
7. [Stack Tecnológico](#stack-tecnológico)
8. [Guía de Desarrollo](#guía-de-desarrollo)
9. [Testing](#testing)
10. [Deployment](#deployment)
11. [Documentación Adicional](#documentación-adicional)
12. [Soporte y Contacto](#soporte-y-contacto)

---

## Descripción del Proyecto

**Fila Digital** es una plataforma web de gestión de turnos con código QR diseñada para sedes clínicas en Colombia. 

### Objetivos principales
- ✅ Reducir filas físicas en recepción ambulatoria
- ✅ Proporcionar trazabilidad completa de turnos
- ✅ Automatizar enrutamiento de pacientes a admisiones o consultorios
- ✅ Ofrecer experiencia en tiempo real a pacientes, personal de admisiones y médicos
- ✅ Cumplir con regulaciones de HABEAS DATA (Ley 1581 de 2012)

### Características MVP
| Feature | Estado |
|---------|--------|
| Formulario de paciente vía QR | ✅ Especificado |
| Dashboard de admisiones | ✅ Especificado |
| Dashboard de consultorios | ✅ Especificado |
| Pantalla TV pública | ✅ Especificado |
| Tiempo real con WebSockets | ✅ Especificado |
| Auditoría y cumplimiento | ✅ Especificado |

---

## Requisitos del Sistema

### Mínimos
- **Node.js:** 20.0.0 LTS o superior
- **npm:** 10.0.0 o superior
- **PostgreSQL:** 14 o superior (local o cloud)
- **Redis:** 7.0 o superior (para pub/sub y cola de tareas)
- **Git:** para control de versiones

### Recomendados
- **Docker:** para contenedorizar el proyecto
- **Docker Compose:** para orquestar servicios (PostgreSQL, Redis)
- **VS Code:** con extensiones de Prisma, TypeScript, ESLint
- **Postman:** para testing de APIs
- **DBeaver:** para gestión de base de datos

### Compatibilidad de SO
- ✅ macOS (Intel y Apple Silicon)
- ✅ Linux (Ubuntu 20.04+, Debian 11+)
- ✅ Windows 11 + WSL2

---

## Instalación

### Paso 1: Clonar el repositorio

```bash
git clone https://github.com/famisanar/fila-digital.git
cd fila-digital
```

### Paso 2: Instalar dependencias globales

```bash
# Node.js (usar nvm si tienes múltiples versiones)
nvm use 20

# PostgreSQL (si lo vas a usar localmente)
# macOS: brew install postgresql
# Linux: sudo apt-get install postgresql postgresql-contrib
# Windows: descarga desde https://www.postgresql.org/download/windows/

# Redis (si lo vas a usar localmente)
# macOS: brew install redis
# Linux: sudo apt-get install redis-server
# Windows: usa Docker (recomendado)
```

### Paso 3: Inicializar Docker Compose (opcional pero recomendado)

```bash
# Crear archivo docker-compose.yml en la raíz
# Contendrá PostgreSQL y Redis pre-configurados

docker-compose up -d

# Verifica que está corriendo:
docker ps
```

### Paso 4: Instalar dependencias del proyecto

```bash
# En la raíz del monorepo
npm install

# Esto instala dependencias compartidas e ignora workspaces (node_modules global)
# Los workspaces (backend/ y frontend/) instalan sus propias dependencias
```

### Paso 5: Configurar variables de entorno

```bash
# Copiar archivo de ejemplo a .env.local
cp .env.example .env.local

# Editar .env.local con valores reales (especialmente DATABASE_URL y REDIS_URL)
nano .env.local  # o abre con tu editor favorito

# Hacer lo mismo en backend y frontend si tienen archivos .env propios
cp backend/.env.example backend/.env.local
cp frontend/.env.example frontend/.env.local
```

**Variables críticas en .env.local:**
```bash
# Base de datos
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/fila_digital_dev?schema=public"

# Redis
REDIS_URL="redis://localhost:6379"

# Backend
BACKEND_PORT=3001
BACKEND_URL=http://localhost:3001

# Frontend
FRONTEND_PORT=3000
FRONTEND_URL=http://localhost:3000

# JWT
JWT_SECRET="tu_clave_super_secreta_minimo_32_caracteres_random_aqui"
```

### Paso 6: Inicializar base de datos

```bash
# Crear esquema y tablas en PostgreSQL
npm run db:migrate

# Poblar con datos iniciales de prueba
npm run db:seed

# (Opcional) Abrir Prisma Studio para ver los datos
npm run db:studio
```

---

## Configuración

### Estructura de directorios

```
fila-digital/
├── backend/
│   ├── src/
│   │   ├── server.ts              # Punto de entrada
│   │   ├── config/                # Configuración
│   │   ├── routes/                # Endpoints API
│   │   ├── services/              # Lógica de negocio
│   │   ├── middleware/            # JWT, CORS, validation
│   │   ├── websocket/             # Socket.IO setup
│   │   ├── jobs/                  # BullMQ jobs (no-show timer)
│   │   └── utils/                 # Helpers
│   ├── prisma/
│   │   ├── schema.prisma          # Definición de BD
│   │   ├── migrations/            # Migraciones
│   │   └── seed.ts                # Datos iniciales
│   ├── tests/                     # Tests E2E
│   ├── package.json
│   ├── .env.example
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── paciente/          # Formulario QR
│   │   │   ├── admisiones/        # Dashboard admisiones
│   │   │   ├── consultorio/       # Dashboard consultorio
│   │   │   ├── tv/[token]/        # Pantalla TV pública
│   │   │   ├── login/             # Autenticación
│   │   │   └── layout.tsx         # Layout global
│   │   ├── components/            # Componentes reutilizables
│   │   ├── hooks/                 # Custom hooks
│   │   ├── lib/
│   │   │   ├── api.ts             # Cliente HTTP
│   │   │   ├── ws.ts              # Cliente WebSocket
│   │   │   └── auth.ts            # Lógica de auth
│   │   ├── types/                 # Tipos TypeScript
│   │   └── styles/                # Global CSS
│   ├── public/                    # Assets estáticos
│   ├── package.json
│   ├── .env.example
│   ├── next.config.ts
│   └── tailwind.config.ts
├── .env.example
├── docker-compose.yml
├── Dockerfile
├── .gitignore
├── README.md (este archivo)
└── package.json (monorepo root)
```

### Configuración de la Sede Piloto

Los datos iniciales de configuración se crean automáticamente en `npm run db:seed`:

| Parámetro | Valor |
|-----------|-------|
| Nombre sede | Clínica Famisanar — Sede Piloto |
| Ciudad | Bucaramanga |
| Horario apertura | 07:00 |
| Horario cierre | 17:00 |
| Módulos de admisión | 3 |
| Consultorios | 4 |
| Límite turnos/día | 200 |
| Timeout no-show | 5 minutos |

**Para cambiar estos valores:**

1. Edita `backend/prisma/seed.ts` y ejecuta `npm run db:reset`
2. O usa el panel de configuración (módulo F5 en backlog) una vez el sistema esté corriendo

---

## Ejecución

### Desarrollo (todos los servicios)

```bash
# En la raíz del proyecto
npm run dev

# Esto inicia:
# - Backend en http://localhost:3001
# - Frontend en http://localhost:3000
# - Ambos en modo watch (se recompilan al cambiar archivos)
```

### Solo Backend

```bash
npm run dev:backend

# Backend escucha en http://localhost:3001
# API docs: http://localhost:3001/docs (Swagger, si está implementado)
```

### Solo Frontend

```bash
npm run dev:frontend

# Frontend en http://localhost:3000
```

### Acceso a los dashboards en desarrollo

| Interface | URL | Usuario (si aplica) |
|-----------|-----|-------------------|
| **Formulario QR** | http://localhost:3000/paciente | No requiere login |
| **Dashboard Admisiones** | http://localhost:3000/admisiones | j.lopez@admisiones.local / Admin123!@# |
| **Dashboard Consultorio** | http://localhost:3000/consultorio | dr.perez@consultorio.local / Admin123!@# |
| **Pantalla TV** | http://localhost:3000/tv/[token] | Sin login (URL pública) |
| **Superadmin** | http://localhost:3000/admin | admin@fila-digital.local / Admin123!@# |

**El token TV se imprime al ejecutar `npm run db:seed`**

---

## Stack Tecnológico

### Backend
```
Fastify 4.x
├── TypeScript 5.x
├── Prisma 5.x (ORM)
├── PostgreSQL 14+
├── Redis 7+
├── Socket.IO 4.x (WebSockets)
├── JWT (autenticación)
├── BullMQ (cola de tareas)
├── Zod (validación)
├── Pino (logging)
└── Jest (testing)
```

### Frontend
```
Next.js 14 (App Router)
├── TypeScript 5.x
├── React 18.x
├── Tailwind CSS 3.x
├── shadcn/ui (componentes)
├── Zustand (estado global)
├── React Hook Form (formularios)
├── Socket.IO client (WebSockets)
└── Vitest (testing)
```

### Infraestructura
```
PostgreSQL 14+
Redis 7+
Docker + Docker Compose
Vercel (frontend deployment)
Railway / Render (backend deployment)
```

---

## Guía de Desarrollo

### Convenciones de Código

#### TypeScript
- Strict mode siempre (`strict: true` en tsconfig.json)
- Tipos explícitos en funciones públicas
- Usar tipos importados de `@prisma/client` para modelos
- Enums para valores finitos

#### Rutas API
- RESTful: `GET /api/turnos`, `POST /api/turnos`, `PATCH /api/turnos/:id`
- Prefijo `/api/` obligatorio
- Respuestas siempre en JSON
- Status codes HTTP estándar (200, 201, 400, 401, 403, 404, 500)

#### Componentes React
- Functional components (hooks)
- Carpeta por feature (ej. `components/turno/`)
- Archivos separados: component.tsx, types.ts, hooks.ts, utils.ts
- Props interface explícita

#### Base de datos
- Nombres en snake_case (tablas y columnas)
- IDs siempre como UUID (cuid() en Prisma)
- Timestamps: `creado_en` y `actualizado_en` en toda entidad
- Índices en campos que se usan en WHERE, JOIN, ORDER BY

### Agregar una nueva funcionalidad

Ejemplo: Agregar endpoint para obtener KPIs del día

```bash
# 1. Crear tipo en backend/src/types/kpi.ts
export interface DayKPI {
  totalTurnos: number;
  completados: number;
  enEspera: number;
  tiempoPromedioMinutos: number;
}

# 2. Crear servicio en backend/src/services/kpiService.ts
export async function getDayKPI(sedeId: string): Promise<DayKPI> {
  // Lógica aquí
}

# 3. Crear ruta en backend/src/routes/kpi.ts
fastify.get('/api/kpi/:sedeId', async (request, reply) => {
  const kpi = await getDayKPI(request.params.sedeId);
  reply.send(kpi);
});

# 4. Crear hook en frontend/src/hooks/useKPI.ts
export function useKPI(sedeId: string) {
  // fetch y estado
}

# 5. Usar en componente
import { useKPI } from '@/hooks/useKPI';
export default function KPIDisplay() {
  const { data: kpi } = useKPI('sede-id');
  // render
}
```

### Workflow Git

```bash
# Crear rama para feature
git checkout -b feature/nombre-descriptivo

# Hacer cambios, commits pequeños y descriptivos
git add .
git commit -m "feat: agregar endpoint de KPI"

# Push a rama
git push origin feature/nombre-descriptivo

# Crear Pull Request en GitHub
# Descripción: qué cambia, por qué, testing hecho
# Esperar code review

# Merge a main
```

---

## Testing

### Backend

```bash
# Tests unitarios
npm run test:backend

# Tests con cobertura
npm run test:backend -- --coverage

# Tests E2E
npm run test:e2e

# Watch mode (reejecutar al cambiar archivos)
npm run test:backend -- --watch
```

**Estructura:**
```
backend/tests/
├── unit/
│   ├── services/
│   ├── utils/
│   └── middleware/
├── e2e/
│   ├── turnos.test.ts
│   ├── admisiones.test.ts
│   └── auth.test.ts
└── fixtures/  # Datos de prueba
```

### Frontend

```bash
# Tests
npm run test:frontend

# Watch mode
npm run test:frontend -- --watch

# Cobertura
npm run test:frontend -- --coverage
```

### Checklist de QA antes de merge

- [ ] Tests pasan (backend y frontend)
- [ ] Lint pasa (`npm run lint`)
- [ ] Código está formateado (`npm run format`)
- [ ] Migraciones Prisma incluidas (si hay cambios de schema)
- [ ] Documentación actualizada (README, JSDoc)
- [ ] No hay console.log ni comentarios TODO no resueltos
- [ ] Performance: no hay queries N+1 sin justificación

---

## Deployment

### Staging (pre-producción)

```bash
# Build de ambos servicios
npm run build

# Tests
npm run test

# Deploy a staging
# (instrucciones específicas según plataforma)
```

### Producción

```bash
# Asegurar que estamos en main y todo está commiteado
git status

# Build
npm run build

# Tests finales
npm run test

# Tag de versión
git tag -a v0.1.0 -m "Release v0.1.0"
git push origin v0.1.0

# Deploy a producción (mediante CI/CD pipeline)
# Ver .github/workflows/deploy.yml
```

### Usando Docker

```bash
# Build imagen
npm run docker:build

# Run localmente
npm run docker:run

# Push a registry
docker tag fila-digital:latest turegistry.com/fila-digital:0.1.0
docker push turegistry.com/fila-digital:0.1.0

# Deploy a Kubernetes o ECS
# (configuración específica según infraestructura)
```

### Variables de entorno en producción

Usar gestor de secretos (Doppler, AWS Secrets Manager):
```bash
# NO poner estos valores en git
JWT_SECRET="[aleatorio_muy_largo]"
DATABASE_URL="[credenciales_db_prod]"
REDIS_URL="[redis_prod]"
SENTRY_DSN="[tu_sentry]"
```

---

## Documentación Adicional

- **Especificación Funcional Completa:** Ver `EspecificacionTurnos_Famisanar.md`
- **Modelo de Datos:** Ver schema.prisma (comentarios en línea)
- **Estados del Turno:** Ver sección H de la especificación
- **Reglas de Negocio:** Ver sección C de la especificación
- **API Docs:** Se generarán en `/docs` cuando esté implementado Swagger

### Lecturas recomendadas

1. **Para entender el flujo:** Sección B de especificación
2. **Para entender reglas:** Sección C de especificación
3. **Para entender arquitectura:** Sección F de especificación
4. **Para entender UI:** Sección I de especificación (wireframes)

---

## Troubleshooting

### "Connection refused" en PostgreSQL

```bash
# Verifica que PostgreSQL está corriendo
psql --version

# Si usas Docker Compose
docker-compose logs postgres

# Verifica DATABASE_URL en .env.local
echo $DATABASE_URL
```

### "Cannot find module '@prisma/client'"

```bash
# Regenerar cliente Prisma
cd backend
npx prisma generate
```

### "Port 3000 already in use"

```bash
# Encuentra el proceso
lsof -i :3000

# Mata el proceso
kill -9 <PID>

# O usa otro puerto
FRONTEND_PORT=3002 npm run dev:frontend
```

### WebSocket no conecta

```bash
# Verifica que backend está corriendo en http://localhost:3001
curl http://localhost:3001/health

# Verifica CORS en backend
# Debe incluir FRONTEND_URL en orígenes permitidos

# Mira logs del navegador (F12 > Console)
# Busca errores de WebSocket
```

---

## Soporte y Contacto

### Reportar bugs
1. Abre un issue en GitHub con:
   - Descripción clara del problema
   - Pasos para reproducir
   - Logs relevantes
   - Versión de Node.js y navegador

### Hacer preguntas
- Slack: canal #fila-digital-dev
- Email: dev@famisanar.co

### Contribuir
1. Fork el repositorio
2. Crea rama de feature
3. Haz commits descriptivos
4. Push a la rama
5. Abre Pull Request con descripción

---

## Licencia

**Propiedad intelectual de Famisanar Colombia.**  
Uso restringido. Más información en LICENSE.

---

## Changelog

### v0.1.0 — 2025-05-15
- ✅ Especificación funcional completada
- ✅ Schema Prisma diseñado
- ✅ Estructura del proyecto creada
- ✅ Seeds de datos iniciales
- ⏳ Implementación de módulos (en progreso)

---

**Última actualización:** Mayo 2025  
**Estado del proyecto:** MVP en desarrollo  
**Próxima revisión:** Cuando se hayan implementado Fase 1-2 del backlog
