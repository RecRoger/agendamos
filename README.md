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
- Windows: [Visual C++ Redistributable](https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist) (lo necesita la base en memoria de los tests e2e)

## Desarrollo

```powershell
npm install
Copy-Item apps/api/.env.example apps/api/.env
npm run services:up
npm run dev
```

- Web: http://localhost:4200 (redirige `/api` a la API)
- API: http://localhost:3000/api/v1/health
- Emails de prueba: http://localhost:8025

## Comandos

| Comando | Hace |
| --- | --- |
| `npm run dev` | Levanta shared (watch), API, worker y web |
| `npm run services:up` / `services:down` | Inicia o detiene MongoDB, Redis y Mailpit |
| `npm test` | Tests unitarios y e2e de la API, y tests de la web |
| `npm run lint` / `typecheck` / `build` | Lo mismo que corre la CI |
