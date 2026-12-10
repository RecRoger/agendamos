# Agendamos

Agenda, cupos y avisos para talleres y espacios de clases.
Diseño: [docs/modelo-datos.md](docs/modelo-datos.md), [docs/api.md](docs/api.md), [docs/plan-mvp.md](docs/plan-mvp.md).

## Estructura

| Carpeta | Qué es |
| --- | --- |
| `apps/api` | NestJS: API HTTP (`src/main.ts`) y worker de BullMQ (`src/worker.ts`) |
| `apps/web` | Angular 21: panel y páginas públicas |
| `packages/shared` | Tipos y constantes compartidos |

## Requisitos

- Node 22.12 o más nuevo y npm 10
- Docker Desktop (para MongoDB, Redis y Mailpit en local)

Los tests e2e no necesitan Docker: levantan MongoDB 8.0 en memoria (versión fijada en `apps/api/package.json`; la primera vez la descargan).

## Desarrollo

```powershell
npm install
Copy-Item apps/api/.env.example apps/api/.env   # y completar JWT_ACCESS_SECRET / JWT_REFRESH_SECRET
npm run services:up
npm run dev
```

- Web: http://localhost:4200 (redirige `/api` a la API)
- API: http://localhost:3000/api/v1/health
- Documentación (Swagger, fuera de producción): http://localhost:3000/api/docs — JSON en `/api/docs/openapi.json`
- Emails de prueba: http://localhost:8025

## Comandos

| Comando | Hace |
| --- | --- |
| `npm run dev` | Levanta shared (watch), API, worker y web |
| `npm run services:up` / `services:down` | Inicia o detiene MongoDB, Redis y Mailpit |
| `npm test` | Tests unitarios y e2e de la API, y tests de la web |
| `npm run lint` / `typecheck` / `build` | Lo mismo que corre la CI |
