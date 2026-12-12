# QA en Render + Supabase — DigiDocTravel

Entorno QA 100% gratis, igual que SincroElectric (`docs/QA_RENDER_SUPABASE.md`
de ese repo). Backend y frontend en Render, base de datos en Supabase.

## Arquitectura QA

```
navegador → https://digidoc-qa-web.onrender.com (estático, Angular build qa)
               │ environment.qa.ts: apiUrl=https://digidoc-qa-api.onrender.com
               ▼
          https://digidoc-qa-api.onrender.com (Docker NestJS, free 512 MB)
               │ DATABASE_URL (SSL) + DB_SYNCHRONIZE=true
               ▼
          Supabase Postgres (free 500 MB, São Paulo)
```

`render.yaml` (raíz del repo) es el Blueprint: crea los 2 servicios y
despliega la rama `qa` (auto-deploy en cada push).

Adaptaciones ya hechas en el código para este entorno:

| Pieza | Cambio |
|---|---|
| DB | `app.module.ts` acepta `DATABASE_URL` + SSL; `DB_SYNCHRONIZE=true` crea tablas (no hay `init.sql`) |
| Caché | Sin `REDIS_HOST` usa caché en memoria (Render free no tiene Redis). Con `REDIS_HOST` (Docker local) sigue usando Redis |
| Kafka | No se conecta en runtime real (solo comentarios), no se necesita broker |
| Health | `GET /api/health` → `{"status":"ok"}` (healthCheckPath de Render) |
| Frontend | `environment.apiUrl` + configuración Angular `qa` (`ng build --configuration qa`); local sigue con proxy `/api` |
| Seed | `AuthSeeder` crea roles base y, si `QA_ADMIN_PASSWORD` está definida, el usuario admin QA. `CatalogSeeder` siembra países/universidades |

## 1. Supabase (DB) — crear desde cero

1. Crear cuenta/proyecto free en https://supabase.com, región **South America (São Paulo)**.
2. **No correr ningún SQL**: con `DB_SYNCHRONIZE=true` TypeORM crea las
   tablas al primer arranque del backend, y los seeders siembran catálogo,
   roles y admin.
3. Settings → Database → Connection string → copiar la URI
   (directa puerto 5432; si da problemas de conexión desde Render, usar
   el **pooler** puerto 6543). Es la `DATABASE_URL` del API.
4. Nota: el proyecto se pausa tras 7 días sin actividad (1 clic para reactivar).

## 2. Render (Blueprint)

1. New → Blueprint → conectar el repo `DigiDocTravel` → rama `qa` → Apply
   (lee `render.yaml`: crea `digidoc-qa-api` y `digidoc-qa-web`).
2. En `digidoc-qa-api` → Environment:
   - `DATABASE_URL` = URI de Supabase (paso 1.3)
   - `QA_ADMIN_PASSWORD` = clave del admin QA (ej. `admin123`, cambiar tras entrar)
   - `CORS_ORIGIN` = URL pública del web: `https://digidoc-qa-web.onrender.com`
     (si Render asignó otro nombre, usar el real)
3. Si Render asignó nombres distintos a `digidoc-qa-api`/`digidoc-qa-web`,
   ajustar `digidoc-travel-frontend/src/environments/environment.qa.ts`
   (`apiUrl`) y pushear a `qa` para reconstruir el web.
4. Verificar: abrir `https://digidoc-qa-api.onrender.com/api/health`
   → `{"status":"ok"}` (el primer arranque puede tardar ~60 s).
5. Entrar al web con `admin@digidoc.qa` / la clave de `QA_ADMIN_PASSWORD`.

## Límites conocidos (free)

- Render duerme el backend a los 15 min sin tráfico (cold start ~60 s).
- Al despertar, la caché en memoria se pierde: toca volver a hacer login
  y se pierden los refresh tokens activos (comportamiento aceptado en QA).
- Sin disco persistente: nada que guardar en disco (documentos = metadatos).
- `DB_SYNCHRONIZE=true` es solo para QA: crea/ajusta tablas según entidades.
  Apagarlo antes de cualquier despliegue real con datos.
- Supabase free se pausa a los 7 días sin actividad.

## Verificación local sin desplegar

```bash
# Backend con Postgres local (docker-compose levanta postgres/redis/kafka)
docker compose up -d postgres redis
cd digidoc-travel-backend && npm run build && npm test
cd ../digidoc-travel-frontend && npx ng build --configuration qa
```
