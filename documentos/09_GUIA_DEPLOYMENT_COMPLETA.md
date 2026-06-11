# 🚀 GUÍA DE DEPLOYMENT — Fila Digital MVP

**Versión:** 1.0.0  
**Última actualización:** Mayo 31, 2025  
**Tiempo estimado:** 30 minutos (local), 2 horas (production)

---

## 📋 ÍNDICE

1. [Desarrollo Local](#desarrollo-local)
2. [Testing](#testing)
3. [Staging](#staging)
4. [Producción](#producción)
5. [Monitoreo](#monitoreo)
6. [Troubleshooting](#troubleshooting)

---

## 🏠 DESARROLLO LOCAL

### **Requisitos Previos**

```bash
✅ Node.js 20+
✅ npm o yarn
✅ PostgreSQL 15+
✅ Redis 7+
✅ Git

# Verificar versiones
node --version    # v20.0.0+
npm --version     # 10.0.0+
psql --version    # psql 15+
redis-cli --version
```

### **1. Clonar o preparar archivos**

```bash
# Crear proyecto
mkdir fila-digital && cd fila-digital

# Crear estructura
mkdir -p backend frontend

# Copiar los 35 archivos a sus ubicaciones
# (Los archivos backend_* van a backend/src/...)
# (Los archivos frontend_* van a frontend/src/...)
```

### **2. Configurar Backend**

```bash
cd backend

# Copiar variables de entorno
cp .env.example .env

# Editar .env con credenciales locales
# Cambiar DATABASE_URL y REDIS_URL
nano .env

# Instalar dependencias
npm install

# Crear base de datos
createdb fila_digital_dev

# Migrar schema
npx prisma migrate dev --name init

# Cargar seed
npm run db:seed

# Iniciar servidor
npm run dev
# → Backend en http://localhost:3001
```

### **3. Configurar Frontend**

```bash
cd frontend

# Copiar variables de entorno
cp .env.example .env

# (No necesita edición para local, usa localhost:3001)

# Instalar dependencias
npm install

# Iniciar desarrollo
npm run dev
# → Frontend en http://localhost:3000
```

### **4. Verificar que todo funciona**

```bash
# En otra terminal
curl http://localhost:3001/health
# Debe responder: { "status": "ok", ... }

# Probar login
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@fila-digital.local","password":"Admin123!@#"}'
```

---

## ✅ TESTING

### **Tests Unitarios**

```bash
cd backend

# Instalar jest (si no está)
npm install --save-dev jest @types/jest ts-jest

# Ejecutar tests
npm test

# Con cobertura
npm test -- --coverage
```

### **Manual Testing**

**Flujo paciente:**
1. Ir a http://localhost:3000/paciente?sede_id=<ID>
2. Llenar formulario de 4 pantallas
3. Verificar que se crea el turno
4. Comprobar código en BD: `SELECT * FROM "Turno"`

**Flujo admisiones:**
1. Login en http://localhost:3000/login con `j.lopez@admisiones.local`
2. Ver cola de pacientes
3. Llamar siguiente
4. Derivar a consultorio
5. Verificar cambio en BD

**Flujo consultorio:**
1. Login con `dr.perez@consultorio.local`
2. Ver pendientes
3. Llamar paciente
4. Iniciar atención
5. Completar atención
6. Ver cronómetro funcionando

**Pantalla TV:**
1. Obtener token: `POST /api/tv/sesion` (como coordinador)
2. Ir a http://localhost:3000/tv/<TOKEN>
3. Cuando se llama un turno, debe mostrar en la TV
4. Verificar sonido y animación

---

## 🔄 STAGING

### **1. Preparar Staging Server**

```bash
# En servidor staging (ej: DigitalOcean, AWS, Render)

# SSH a servidor
ssh ubuntu@staging.example.com

# Instalar dependencias del sistema
sudo apt update
sudo apt install -y nodejs npm postgresql redis-server git

# Crear usuario para app
sudo useradd -m -s /bin/bash filapp
sudo su - filapp
```

### **2. Deploy Backend a Staging**

```bash
# Clone repository
git clone https://github.com/tu-org/fila-digital.git
cd fila-digital/backend

# Setup
cp .env.staging .env

# Variables importantes en .env.staging:
# DATABASE_URL=postgresql://user:pass@db.staging.com:5432/fila_digital
# REDIS_URL=redis://redis.staging.com:6379
# JWT_SECRET=<cambiar_a_algo_seguro>
# NODE_ENV=staging
# BACKEND_HOST=0.0.0.0
# BACKEND_PORT=3001

# Instalar y migrar
npm install
npm run db:migrate

# Iniciar con PM2
npm install -g pm2
pm2 start "npm run start" --name "fila-backend"
pm2 save
pm2 startup
```

### **3. Deploy Frontend a Staging**

```bash
cd ../frontend

# Build
npm run build

# Servir con servidor estático (ej: usando serve)
npm install -g serve
serve -s .next -l 3000

# O mejor: usar Vercel directamente
vercel --prod --token $VERCEL_TOKEN
```

### **4. Probar en Staging**

```bash
# Ejecutar smoke tests
curl https://staging.fila-digital.com/health
curl https://staging.fila-digital.com/api/auth/login \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@fila-digital.local","password":"Admin123!@#"}'

# Verificar logs
pm2 logs fila-backend

# Monitorar
pm2 monit
```

---

## 🌍 PRODUCCIÓN

### **1. Infraestructura Recomendada**

```
┌─────────────────────────────────────────┐
│          Vercel (Frontend)              │
│   https://fila-digital.com              │
│   Auto-deploy desde GitHub              │
└──────────────────┬──────────────────────┘
                   │ HTTPS
┌──────────────────┴──────────────────────┐
│         Render / Railway (API)          │
│    https://api.fila-digital.com         │
│   Node.js, Fastify, WebSocket.IO        │
└──────────────────┬──────────────────────┘
                   │
        ┌──────────┴──────────┐
        │                     │
    ┌───▼────┐           ┌───▼─────┐
    │  PG    │           │  Redis  │
    │  16+   │           │  Cloud  │
    └────────┘           └─────────┘
```

### **2. Deploy Backend a Producción**

**Opción A: Render.com (Recomendado)**

```bash
# 1. Push a GitHub
git add .
git commit -m "Deploy to prod"
git push origin main

# 2. En render.com
# - Crear nuevo Web Service
# - Conectar GitHub repo
# - Especificar Start Command: npm run start
# - Agregar variables de entorno:

DATABASE_URL=postgresql://...
REDIS_URL=redis://...
JWT_SECRET=<generar: openssl rand -base64 64>
NODE_ENV=production
CORS_ORIGINS=https://fila-digital.com
BACKEND_HOST=0.0.0.0
BACKEND_PORT=3000
```

**Opción B: Railway.app**

```bash
# Instalar CLI
npm i -g @railway/cli

# Login
railway login

# Deploy
railway link
railway up
```

### **3. Deploy Frontend a Producción**

**Con Vercel (Automático):**

```bash
# 1. En Vercel dashboard
# - Importar proyecto GitHub
# - Configurar build:
#   Build Command: npm run build
#   Output Directory: .next
# - Agregar variables:
#   NEXT_PUBLIC_API_URL=https://api.fila-digital.com

# 2. Auto-deploy en cada push a main
```

### **4. Configurar dominio y HTTPS**

```bash
# Apuntar DNS a Vercel (frontend)
A record:  76.76.19.61
CNAME:     cname.vercel-dns.com

# Backend en subdomain
API_CNAME: api.fila-digital.com → render.onrender.com

# SSL automático incluido en Vercel y Render
```

### **5. Backup de Base de Datos**

```bash
# Configurar backups automáticos
# En Render PostgreSQL: Enable automated backups

# O manualmente:
pg_dump -h db.render.com -U user fila_digital \
  | gzip > backup-$(date +%Y%m%d).sql.gz

# Restaurar si es necesario:
gunzip < backup-20250531.sql.gz | psql -h db.new.com -U user fila_digital
```

---

## 📊 MONITOREO

### **1. Logs**

```bash
# En Render/Railway: Dashboard > Logs
# En backend local:
pm2 logs fila-backend

# En frontend:
# Vercel: Deployments > Logs

# Buscar errores:
pm2 logs --err
tail -f /var/log/app.log
```

### **2. Alertas**

```bash
# Configurar Sentry
npm install @sentry/node

# En backend/src/server.ts:
import * as Sentry from "@sentry/node";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 1.0,
});

# En Sentry.io:
# - Crear proyecto
# - Alertas por error rate >5%
# - Slack integration
```

### **3. Métricas**

```bash
# Health endpoint (cada 60s)
curl https://api.fila-digital.com/health

# Respuesta esperada:
{
  "status": "ok",
  "uptime": 3600,
  "environment": "production"
}
```

### **4. Performance**

```bash
# Usar herramientas de monitoreo
# Vercel: Analytics > Performance
# Sentry: Performance > Transactions

# Objetivos:
- First Contentful Paint (FCP): < 1.5s
- Largest Contentful Paint (LCP): < 2.5s
- Cumulative Layout Shift (CLS): < 0.1
- API response time: < 200ms
- WebSocket latency: < 50ms
```

---

## 🐛 TROUBLESHOOTING

### **Error: Cannot find module 'X'**

```bash
# Reinstalar dependencias
cd backend && npm install
cd frontend && npm install
```

### **Error: Connection refused (BD)**

```bash
# Verificar PostgreSQL
sudo systemctl status postgresql

# O usar herramienta cloud:
# Verifica DATABASE_URL
echo $DATABASE_URL

# Test conexión
psql $DATABASE_URL -c "SELECT 1"
```

### **Error: Cannot connect to Redis**

```bash
# Verificar Redis
redis-cli ping
# Debe responder: PONG

# Si no funciona:
sudo systemctl start redis-server
```

### **WebSocket no conecta**

```bash
# Verificar CORS
# En backend/src/server.ts, revisar:
corsOrigins: (process.env.CORS_ORIGINS || "http://localhost:3000").split(",")

# En frontend, verificar:
const socket = io(process.env.NEXT_PUBLIC_API_URL, {
  auth: { token }
})
```

### **JWT token invalid**

```bash
# Regenerar JWT_SECRET
openssl rand -base64 64

# Cambiar en .env y reiniciar servidor
npm run dev
```

### **Base de datos corrupta**

```bash
# Backup
pg_dump fila_digital > backup.sql

# Recrear
dropdb fila_digital
createdb fila_digital

# Restaurar
psql fila_digital < backup.sql

# O migrar desde cero:
npx prisma migrate reset
npm run db:seed
```

---

## ✅ CHECKLIST FINAL DE DEPLOYMENT

```
ANTES DE STAGING:
☑️ Todos los tests pasan
☑️ No hay console errors
☑️ Variables de entorno actualizadas
☑️ CORS configurado
☑️ BD migrada y seed cargado
☑️ WebSocket funciona
☑️ Autenticación funciona

ANTES DE PRODUCCIÓN:
☑️ Staging probado completamente
☑️ Backup de BD configurado
☑️ Monitoreo y alertas activos
☑️ SSL/HTTPS habilitado
☑️ Rate limiting configurado
☑️ WAF activado
☑️ Logs centralizados (Sentry)
☑️ Health checks configurados
☑️ Disaster recovery plan
☑️ Runbooks documentados

DESPUÉS DEL DEPLOY:
☑️ Verificar health endpoint
☑️ Test de login
☑️ Test de creación de turno
☑️ Verificar WebSocket
☑️ Monitorear logs por 24h
☑️ Estar atento a alertas
```

---

## 📞 SOPORTE DURANTE PILOTO

```
Horas de soporte: 24/7 durante primeras 2 semanas

Escalación:
- Nivel 1: Logs y monitoreo
- Nivel 2: Investigación de BD
- Nivel 3: Deployments de hotfix
- Nivel 4: Rollback completo

Contacto:
- Slack: #fila-digital-support
- Email: support@example.com
- Phone: +57 (7) 6428000 ext. 1234
```

---

**¡Listo! Fila Digital está lista para producción.** 🎉
