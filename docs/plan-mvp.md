# Plan de implementación del MVP — Agendamos

Estado: **aprobado** (2026-12-10). Se usa Angular 21 por compatibilidad con Node 22.16; migrar a Angular 22 al actualizar Node. Basado en [modelo-datos.md](modelo-datos.md) y [api.md](api.md).

Ritmo: ~10 h por semana. Estimación total: **~140 h, unas 14 semanas**. Las horas son orientativas e incluyen pruebas.

## Criterio

- Avanzar por **porciones verticales**: cada fase termina con algo usable de punta a punta (API + pantalla + pruebas), en el orden de las historias de usuario.
- Probar con el taller de cerámica lo antes posible: **piloto interno al terminar la fase 5** (reserva, cancelación y recuperación andando), aunque los avisos sigan a mano.
- Lo más simple que funcione: un repo, una API, un proceso worker, sin microservicios ni librerías grandes que no hagan falta.

## Estructura del repositorio

Un solo repo con npm workspaces (sin Nx, para no sumar herramientas):

```
agendamos/
├─ apps/
│  ├─ api/            NestJS: API HTTP + worker BullMQ (mismo código, dos comandos de arranque)
│  └─ web/            Angular: panel del taller (/app) y páginas públicas (/t/:slug, /r/:token)
├─ packages/
│  └─ shared/         Tipos TS de respuestas, enums (roles, estados de reserva y pago), lista de variables de plantillas
├─ docs/
├─ docker-compose.yml MongoDB (replica set de un nodo) + Redis + Mailpit
└─ .github/workflows/ CI: lint, tests y build
```

### Módulos de la API

`auth`, `business`, `users`, `activities`, `schedules`, `sessions`, `contacts`, `bookings`, `templates`, `messages`, `public`, `jobs` (procesadores BullMQ), y `common` (plugin de `businessId`, guards de rol, filtro de errores con el formato de api.md, utilidades de fechas con Luxon).

### Frontend

- Angular con componentes standalone y signals. **Angular Material** para formularios, diálogos y listas (accesible y rápido de armar en celular).
- Calendario propio en vista **agenda/lista por día y semana** (más usable en celular que una grilla). Sin FullCalendar en el MVP.
- Dos zonas con rutas separadas y cargadas a demanda: panel (con login) y público (sin login, liviano).

### Pruebas

- API: tests e2e de Nest contra `mongodb-memory-server` en modo replica set (las transacciones funcionan). Foco en: aislamiento por taller, cupo con reservas simultáneas, plazos de cancelación, créditos de recuperación, recordatorio una sola vez.
- Web: pocas pruebas de componentes; un test Playwright del flujo público de reserva (fase 9).

---

## Fases

### Fase 0 — Base del proyecto (~8 h, semana 1)

- `git init`, workspaces, scaffold de Nest y Angular, ESLint + Prettier.
- `docker-compose` con Mongo replica set, Redis y Mailpit (bandeja de emails local).
- Configuración por variables de entorno validadas al arrancar.
- CI en GitHub Actions.

**Listo cuando**: `npm run dev` levanta API, worker y web; CI en verde.

### Fase 1 — Taller, equipo y login · Historia 1 (~20 h, semanas 2–3)

- Esquemas `businesses` y `users`; plugin que exige `businessId` en toda consulta (con test que falla si falta).
- Signup (crea taller + dueño + plantillas de sistema), login, refresh con rotación, logout, olvidé mi contraseña.
- Invitar tutores y aceptar invitación.
- Cola `email.send` mínima (plantillas internas de invitación y reseteo).
- Web: login, registro, layout del panel para celular, pantalla de equipo, ajustes del taller (nombre, zona horaria, vocabulario, reglas).

**Listo cuando**: un dueño crea su taller, invita a un tutor, el tutor entra y cada uno ve solo su taller; test de aislamiento entre dos talleres.

### Fase 2 — Actividades · Historia 2 (~6 h, semana 4)

- CRUD de actividades con precio y color; archivar.
- Web: lista y formulario.

### Fase 3 — Clases semanales, sueltas y calendario · Historia 3 (~20 h, semanas 4–6)

- `schedules` + generación de sesiones (Luxon, zona del taller) y job diario `sessions.generate`.
- Editar regla (solo sesiones futuras no excepcionales), terminar serie.
- Clases sueltas, editar y cancelar sesiones.
- Web: calendario agenda (día/semana), filtro por actividad y tutor, alta de clase semanal y suelta; el tutor ve solo las suyas.

**Listo cuando**: al crear "Torno, martes 18 h" aparecen 8 semanas de sesiones en el calendario a la hora correcta; tests de generación idempotente.

### Fase 4 — Reserva pública · Historia 4 (~20 h, semanas 7–8)

- Rutas `/public`: datos del taller, actividades, sesiones con lugares libres.
- Reserva en transacción (cupo + contacto + reserva), consentimiento, `pendingUpdate`, token de gestión.
- Email de confirmación con plantilla de sistema y variables.
- Reserva desde el panel (`POST /bookings`).
- Textos de consentimiento y política de privacidad (versión 1).
- Web pública: elegir actividad → sesión → datos → confirmación con link de gestión.

**Listo cuando**: 20 reservas simultáneas a una sesión de 8 lugares dejan exactamente 8 confirmadas (test); llega el email en Mailpit.

### Fase 5 — Cancelar y recuperar · Historia 5 (~14 h, semanas 9–10)

- Página `/r/:token`: ver, cancelar, opciones de recuperación, recuperar.
- Cancelación desde el panel (con `grantRecovery`), cancelación de sesión con crédito a todos.
- Emails de cancelación.

**Listo cuando**: tests de plazo, vencimiento, crédito usado una sola vez y recuperación de recuperación sin crédito.

> **Piloto interno**: desplegar a un entorno de prueba y que el taller de cerámica cargue sus clases reales y pruebe reservas.

### Fase 6 — Asistencia, pagos y fichas · Historia 6 + pagos (~12 h, semana 11)

- Lista de la clase y asistencia masiva.
- Registro de pagos, lista "¿quién me debe?".
- Contactos: lista, búsqueda, ficha con historial, saldo y créditos; grupos (etiquetas, renombrar); aceptar/descartar `pendingUpdate`; anonimizar.

### Fase 7 — Plantillas y mensajes · Historia 7 (~16 h, semanas 12–13)

- CRUD de plantillas, validación y previsualización de variables.
- Envío de email a grupo / sesión / contactos, respetando consentimiento.
- Botones de WhatsApp (`wa.me`) y registro al tocarlos.
- Historial de mensajes.

### Fase 8 — Recordatorio 24 h · Historia 8 (~8 h, semana 13)

- Job con delay y `jobId`, `dedupeKey` único en `messageLogs`, barrido horario de respaldo.

**Listo cuando**: test que ejecuta el job dos veces y verifica un solo envío; reserva cancelada → `skipped`.

### Fase 9 — Puesta en producción (~16 h, semana 14)

- Límites de pedidos, logs estructurados, manejo de errores, alertas básicas.
- Dominio, SPF/DKIM del email, backups de Atlas.
- Test Playwright del flujo público.
- Alta del taller de cerámica en producción y acompañamiento de la primera semana.

---

## Infraestructura propuesta

| Pieza | Propuesta | Por qué |
| --- | --- | --- |
| MongoDB | Atlas (M0 gratis al inicio, M10 al cobrar) | Replica set incluido, backups |
| API + worker + Redis | Railway (o Render) | Un solo lugar para los tres, despliegue desde GitHub, Redis sin límite de comandos (BullMQ hace muchos) |
| Web | Cloudflare Pages | Estático, gratis, rápido en Argentina |
| Email | Resend (o Brevo) | API simple, plan gratis suficiente para el piloto |
| Local | Docker Compose + Mailpit | Sin servicios externos para desarrollar |

Costo estimado del piloto: USD 5–10/mes (Railway) + dominio.

## Riesgos y cómo los cubrimos

| Riesgo | Mitigación |
| --- | --- |
| Olvidar el filtro por `businessId` | Plugin que falla si falta + test de aislamiento en cada módulo |
| Sobreventa de cupos | `$inc` condicionado en transacción + test de concurrencia |
| Errores de hora (UTC vs local) | Luxon en un solo módulo de fechas; tests con zona horaria distinta a la del servidor |
| Emails a spam | Dominio propio con SPF/DKIM antes del piloto real |
| Alcance que crece | Todo lo que no está en las historias va a una lista "después del MVP" |

## Puntos a confirmar

1. **Hosting**: Railway para API, worker y Redis + Cloudflare Pages + Atlas.
2. **Email**: Resend.
3. **UI**: Angular Material y calendario propio en vista agenda.
4. **Piloto**: después de la fase 5, con avisos todavía manuales.
