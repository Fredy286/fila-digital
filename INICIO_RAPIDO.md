# Fila Digital — Guía de Inicio Rápido

## Requisitos previos

- **Node.js 20+** — https://nodejs.org
- **PostgreSQL 16** — local o en la nube (Supabase, Railway, etc.)
- **Redis 7** (opcional para desarrollo, pero necesario para cola de tareas)

---

## 1. Instalar dependencias

```bash
# Desde la carpeta raíz del proyecto
cd fila-digital

# Instalar dependencias del backend
cd backend
npm install

# Instalar dependencias del frontend
cd ../frontend
npm install
```

---

## 2. Configurar la base de datos

Edita el archivo `backend/.env` si es necesario:

```
DATABASE_URL="postgresql://postgres:TU_CONTRASEÑA@localhost:5432/fila_digital_dev?schema=public"
```

Luego ejecuta las migraciones y el seed:

```bash
cd backend

# Generar cliente Prisma
npx prisma generate

# Crear tablas en la base de datos
npx prisma migrate dev --name init

# Cargar datos de prueba (sede, módulos, usuarios, consultorios)
npm run db:seed
```

---

## 3. Iniciar el servidor

**Backend** (terminal 1):
```bash
cd backend
npm run dev
# Corre en http://localhost:3001
```

**Frontend** (terminal 2):
```bash
cd frontend
npm run dev
# Corre en http://localhost:3000
```

---

## 4. Acceder a la aplicación

| URL | Descripción |
|-----|-------------|
| `http://localhost:3000/login` | Login para staff |
| `http://localhost:3000/paciente?sede_id=<ID>` | Formulario QR del paciente |
| `http://localhost:3000/admisiones` | Panel de admisiones |
| `http://localhost:3000/consultorio` | Panel de consultorios |
| `http://localhost:3000/tv/<TOKEN>` | Pantalla TV |
| `http://localhost:3001/health` | Health check del backend |

---

## 5. Credenciales de prueba (del seed)

```
Superadmin:
  email:    admin@fila-digital.local
  password: Admin123!@#

Admisiones:
  email:    j.lopez@admisiones.local
  password: Admin123!@#

Consultorio:
  email:    dr.perez@consultorio.local
  password: Admin123!@#
```

---

## 6. Obtener el ID de la sede y el token del TV

Después de correr el seed, consulta la BD:

```bash
cd backend
npx prisma studio
# Abre en http://localhost:5555 — busca Sede y SesionTV
```

O con psql:
```sql
SELECT id, nombre FROM "Sede";
SELECT token FROM "SesionTV" WHERE activo = true LIMIT 1;
```

---

## Estructura de carpetas

```
fila-digital/
├── backend/
│   ├── src/
│   │   ├── index.ts           # Punto de entrada
│   │   ├── server.ts          # Config Fastify + Socket.IO
│   │   ├── lib/prisma.ts      # Cliente Prisma singleton
│   │   ├── middleware/        # Auth, errores, seguridad
│   │   ├── routes/            # Endpoints API REST
│   │   ├── services/          # Lógica de negocio
│   │   ├── schemas/           # Validación Zod
│   │   ├── types/             # Tipos TypeScript
│   │   └── websocket/         # Setup Socket.IO
│   ├── prisma/
│   │   ├── schema.prisma      # Modelo de datos
│   │   └── seed.ts            # Datos iniciales
│   ├── .env                   # Variables de entorno (dev)
│   └── package.json
├── frontend/
│   ├── src/app/
│   │   ├── layout.tsx         # Layout raíz Next.js
│   │   ├── page.tsx           # Homepage (redirige a login)
│   │   ├── login/             # Pantalla de login
│   │   ├── paciente/          # Formulario QR paciente
│   │   ├── admisiones/        # Panel de admisiones
│   │   ├── consultorio/       # Panel de consultorios
│   │   └── tv/[token]/        # Pantalla TV pública
│   ├── src/hooks/
│   │   ├── useTurno.ts        # Hook para polling de turno
│   │   └── useWebSocket.ts    # Hook para WebSocket
│   ├── src/lib/
│   │   └── api.ts             # Cliente HTTP Axios
│   └── package.json
└── documentos/                # Especificación completa
```
