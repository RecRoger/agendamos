# API — Agendamos

Estado: **aprobado** (2026-12-10). Basada en [modelo-datos.md](modelo-datos.md) (aprobado).

Una sola API NestJS, REST + JSON, con prefijo `/api/v1`.

## Convenciones

- **Autenticación del panel**: `Authorization: Bearer <accessToken>`. JWT de 15 min con `{ sub: userId, businessId, role, tokenVersion }`. El refresh token (30 días) va en cookie `httpOnly`, `Secure`, `SameSite=Strict`, con `path=/api/v1/auth`.
- **Taller**: el `businessId` sale siempre del JWT (panel) o del `slug` / token del link (público). Nunca se acepta en el body ni en la query.
- **Recurso de otro taller** → `404`, no `403`, para no revelar que existe.
- **Fechas**: ISO 8601 en UTC (`2027-03-02T21:00:00.000Z`). Las fechas "de calendario" del taller (`startsOn`, `endsOn`) van como `YYYY-MM-DD` y las horas como `HH:mm`, en la zona del taller. Los filtros `from` / `to` son ISO UTC.
- **Montos**: enteros en centavos (`150000` = $1.500,00), en la moneda del taller.
- **IDs**: `ObjectId` como string.
- **Listas**: `?limit=50&cursor=...` (máx. 100). Respuesta `{ items: [...], nextCursor: string | null }`. El calendario (`/sessions`) no pagina: exige un rango `from`–`to` de hasta 62 días.
- **PATCH** parcial: solo se cambian los campos enviados.
- **Validación**: DTOs con `class-validator`; campos desconocidos → `400`.
- **Errores**:

```json
{ "error": { "code": "SESSION_FULL", "message": "La clase no tiene lugares libres", "details": {} } }
```

| HTTP | code | Cuándo |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Body o query inválidos. `details` lista los campos |
| 401 | `UNAUTHENTICATED` | Falta token, vencido o `tokenVersion` viejo |
| 403 | `FORBIDDEN` | Rol sin permiso (ej. tutor sobre una clase ajena) |
| 404 | `NOT_FOUND` | No existe o es de otro taller |
| 409 | `SESSION_FULL` | Sin cupo |
| 409 | `BOOKING_CLOSED` | La clase ya empezó, está cancelada o pasó `bookingCloseHoursBefore` |
| 409 | `ALREADY_BOOKED` | Ese contacto ya tiene reserva confirmada en la sesión |
| 409 | `RECOVERY_NOT_AVAILABLE` | Sin crédito: canceló tarde, venció, ya se usó o es una recuperación |
| 409 | `RECOVERY_SESSION_INVALID` | Otra actividad, pasada o posterior a `recoverableUntil` |
| 409 | `CAPACITY_BELOW_BOOKED` | Cupo nuevo menor que los lugares ocupados |
| 409 | `LAST_OWNER` | Dejaría al taller sin dueño activo |
| 409 | `EMAIL_TAKEN` | Email de usuario ya registrado |
| 429 | `RATE_LIMITED` | Límite de pedidos (rutas públicas y de auth) |

- **Límites**: rutas `/auth/*` y `/public/*` con `@nestjs/throttler` por IP (ej. 10/min en login y reservas, 60/min en lecturas).

## Permisos

| Recurso | Dueño | Tutor |
| --- | --- | --- |
| Taller, equipo, actividades, reglas semanales | Todo | Ver actividades |
| Sesiones | Todo | Ver las suyas |
| Lista de alumnos de una sesión y asistencia | Todo | Solo en sus sesiones |
| Contactos y grupos | Todo | No (ve nombre y teléfono en la lista de sus sesiones) |
| Reservas y pagos | Todo | Ver en sus sesiones; no edita pagos |
| Plantillas | Todo | Ver y previsualizar |
| Mensajes | A grupos, sesiones o contactos | Solo a alumnos de sus sesiones |
| Historial de mensajes | Todo | Lo que envió él/ella |

Se implementa con un guard de rol (`@Roles('owner')`) más chequeos de "es su sesión" en el servicio.

---

## Auth — `/auth`

| Método | Ruta | Body | Respuesta |
| --- | --- | --- | --- |
| POST | `/auth/signup` | `{ businessName, timezone, ownerName, email, password }` | `201 { accessToken, user, business }` + cookie. Crea taller (slug a partir del nombre), dueño y plantillas de sistema |
| POST | `/auth/login` | `{ email, password }` | `200 { accessToken, user }` + cookie |
| POST | `/auth/refresh` | — (cookie) | `200 { accessToken }` + cookie nueva (rotación) |
| POST | `/auth/logout` | — | `204`, borra la cookie |
| POST | `/auth/password/forgot` | `{ email }` | `204` siempre, exista o no |
| POST | `/auth/password/reset` | `{ token, password }` | `204`. Incrementa `tokenVersion` |
| GET | `/auth/invitations/:token` | — | `200 { email, name, businessName, role }` para mostrar la pantalla |
| POST | `/auth/invitations/:token/accept` | `{ name, password }` | `200 { accessToken, user }` + cookie |
| GET | `/me` | — | `200 { user, business }` (incluye vocabulario y reglas) |

Contraseña: mínimo 10 caracteres.

## Taller — `/business` (dueño)

| Método | Ruta | Body / notas |
| --- | --- | --- |
| GET | `/business` | Datos completos del taller |
| PATCH | `/business` | `{ name?, slug?, timezone?, vocabulary?, rules?, contact?, currency? }`. Cambiar `timezone` no mueve sesiones ya creadas (son UTC); solo afecta las que se generen después |

## Equipo — `/users` (dueño)

| Método | Ruta | Body / notas |
| --- | --- | --- |
| GET | `/users` | Dueños y tutores con `status` |
| POST | `/users/invitations` | `{ email, name, role }` → `201`, envía email con link (48 h) |
| POST | `/users/:id/invitations/resend` | Nuevo token, reenvía |
| PATCH | `/users/:id` | `{ name?, phone?, role?, status? }`. `status: "disabled"` incrementa `tokenVersion`. Error `LAST_OWNER` si corresponde |

## Actividades — `/activities`

| Método | Ruta | Rol | Body / notas |
| --- | --- | --- | --- |
| GET | `/activities?active=true` | ambos | |
| POST | `/activities` | dueño | `{ name, description?, durationMin, defaultCapacity, price?, color? }` |
| PATCH | `/activities/:id` | dueño | Mismos campos + `active`. No cambia sesiones ya creadas |

## Clases semanales — `/schedules` (dueño)

| Método | Ruta | Body / notas |
| --- | --- | --- |
| GET | `/schedules?active=true` | |
| GET | `/schedules/:id` | Incluye próximas sesiones |
| POST | `/schedules` | `{ activityId, tutorId, weekday, startTime, startsOn, endsOn?, durationMin?, capacity? }` → `201`. Genera las sesiones hasta `weeksAhead` en el mismo pedido |
| PATCH | `/schedules/:id` | `{ tutorId?, weekday?, startTime?, durationMin?, capacity?, notify? }`. Se aplica a sesiones futuras con `isException: false`. Si cambia día u hora y hay reservas, `notify: true` avisa por email. `CAPACITY_BELOW_BOOKED` si corresponde |
| POST | `/schedules/:id/end` | `{ endsOn, notify }`. Cancela las sesiones posteriores (con crédito de recuperación) |

Respuesta de PATCH y end: `{ schedule, affectedSessions: n, notifiedBookings: n }`.

## Sesiones — `/sessions`

| Método | Ruta | Rol | Body / notas |
| --- | --- | --- | --- |
| GET | `/sessions?from&to&activityId?&tutorId?` | ambos | Calendario. El tutor recibe solo las suyas. Cada item: `{ id, activity: { id, name, color }, tutor: { id, name }, scheduleId, startAt, endAt, capacity, bookedCount, status, note }` |
| GET | `/sessions/:id` | ambos* | Detalle |
| POST | `/sessions` | dueño | Clase suelta: `{ activityId, tutorId, startAt, durationMin?, capacity?, note? }` |
| PATCH | `/sessions/:id` | dueño | `{ tutorId?, startAt?, durationMin?, capacity?, note?, notify? }`. Marca `isException: true` |
| POST | `/sessions/:id/cancel` | dueño | `{ reason?, notify }`. Cancela la sesión y sus reservas con crédito |
| GET | `/sessions/:id/bookings` | ambos* | Lista de la clase: `{ bookingId, contact: { id, name, phone }, status, attendance, source, payment }` (el tutor no recibe `payment`) |
| PUT | `/sessions/:id/attendance` | ambos* | `{ items: [{ bookingId, attendance: "present" \| "absent" \| null }] }` → `200` lista actualizada. Solo reservas confirmadas; se permite desde 1 h antes del inicio |

\* Tutor: solo si es el tutor de la sesión.

## Contactos — `/contacts` (dueño)

| Método | Ruta | Body / notas |
| --- | --- | --- |
| GET | `/contacts?q&group&limit&cursor` | `q` busca en nombre, email y teléfono |
| POST | `/contacts` | `{ name, email, phone, groups?, notes?, consent: { dataProcessing: true, messages: boolean, textVersion } }`. `source: "staff"` |
| GET | `/contacts/:id` | Ficha + últimas reservas + saldo adeudado + créditos de recuperación vigentes |
| PATCH | `/contacts/:id` | `{ name?, email?, phone?, groups?, notes?, consentMessages? }` |
| POST | `/contacts/:id/pending-update` | `{ action: "accept" \| "discard" }`. Aplica o descarta los datos que llegaron por el link público |
| POST | `/contacts/:id/anonymize` | `204`. Pedido de supresión (Ley 25.326); irreversible |
| GET | `/contacts/groups` | `[{ name, count }]`, para autocompletar y elegir destinatarios |
| POST | `/contacts/groups/rename` | `{ from, to }` → `{ modified: n }` |

## Reservas — `/bookings` (panel)

| Método | Ruta | Rol | Body / notas |
| --- | --- | --- | --- |
| GET | `/bookings?contactId?&sessionId?&paymentStatus?&from?&to?` | dueño | `paymentStatus=pending,partial` = "¿quién me debe?" (incluye clases ya dictadas) |
| POST | `/bookings` | dueño | `{ sessionId, contactId }` o `{ sessionId, contact: { name, email, phone, consent } }`, más `payment?: { status, amountDue?, amountPaid?, method?, note? }` y `notify?` (default `true`). Mismas reglas de cupo |
| POST | `/bookings/:id/cancel` | dueño | `{ grantRecovery?, notify? }`. Por defecto el crédito sigue la regla de plazo; `grantRecovery` la fuerza a `true` o `false` |
| POST | `/bookings/:id/recover` | dueño | `{ sessionId }`. Usa el crédito de esta reserva en otra sesión |
| PATCH | `/bookings/:id/payment` | dueño | `{ status?, amountDue?, amountPaid?, method?, note? }`. Si se envía `amountPaid` sin `status`, el estado se calcula (`pending` / `partial` / `paid`). Sin restricción de fecha: se puede marcar después de la clase |
| POST | `/bookings/:id/resend-link` | dueño | Genera token nuevo (invalida el anterior) y reenvía el email |

## Plantillas — `/templates`

| Método | Ruta | Rol | Body / notas |
| --- | --- | --- | --- |
| GET | `/templates` | ambos | |
| GET | `/templates/variables` | ambos | Lista de variables con descripción y ejemplo |
| POST | `/templates` | dueño | `{ name, channels, subject?, body }`. `kind: "custom"`. Variables desconocidas → `VALIDATION_ERROR` |
| PATCH | `/templates/:id` | dueño | Mismos campos + `active`. Las de sistema no se pueden desactivar |
| DELETE | `/templates/:id` | dueño | Solo `custom` |
| POST | `/templates/preview` | ambos | `{ templateId \| { subject, body }, bookingId? \| contactId? \| sessionId? }` → `{ subject, body }` renderizados |

## Mensajes — `/messages`

Destinatarios (uno de los tres):

```json
{ "group": "Martes 18 h" }
{ "sessionId": "..." }
{ "contactIds": ["...", "..."] }
```

| Método | Ruta | Rol | Body / respuesta |
| --- | --- | --- | --- |
| POST | `/messages/preview-recipients` | ambos* | `{ recipients, channel }` → `{ total, sendable, skipped: [{ contactId, name, reason: "no_consent" \| "no_email" }] }` |
| POST | `/messages/email` | ambos* | `{ templateId, recipients, sessionId? }` → `202 { queued, skipped }`. `sessionId` da contexto a las variables de clase |
| POST | `/messages/whatsapp-links` | ambos* | `{ templateId, recipients, sessionId? }` → `{ items: [{ contactId, name, phone, text, url }] }`. `url` = `https://wa.me/{phone}?text={texto}` |
| POST | `/messages/whatsapp-opened` | ambos* | `{ contactId, templateId, sessionId? }` → `204`. El panel lo llama al tocar el botón; registra un `messageLog` con `channel: "whatsapp_link"` |
| GET | `/message-logs?contactId?&from?&to?` | ambos | Tutor: solo lo enviado por él/ella |

\* Tutor: solo `{ sessionId }` de sus sesiones.

Los mensajes de plantillas `custom` solo se envían a contactos con `consent.messages.accepted`; los transaccionales (confirmación, cancelación, recordatorio) se envían siempre.

---

## Público — `/public` (sin login)

Lo que usa la página de reserva (`/t/{slug}`) y la de gestión de reserva (`/r/{token}`).

| Método | Ruta | Body / respuesta |
| --- | --- | --- |
| GET | `/public/businesses/:slug` | `{ name, vocabulary, contact, timezone, currency, rules: { cancelHoursBefore, recoveryDays }, consentText: { version, dataProcessing, messages } }` |
| GET | `/public/businesses/:slug/activities` | Actividades activas: `{ id, name, description, durationMin, price }` |
| GET | `/public/businesses/:slug/sessions?from&to&activityId?` | Sesiones reservables: `{ id, activityId, startAt, endAt, tutorName, spotsLeft }`. No expone a otros alumnos |
| POST | `/public/businesses/:slug/bookings` | `{ sessionId, name, email, phone, consent: { dataProcessing: true, messages: boolean, textVersion } }` → `201 { booking, manageUrl }`. Envía la confirmación con el mismo link |
| GET | `/public/bookings/:token` | `{ business, activity, session, status, cancelDeadline, canCancel, willGetRecovery, recoverableUntil, recoveredBy }` |
| POST | `/public/bookings/:token/cancel` | `200 { status, cancelledInTime, recoverableUntil }`. Siempre se puede cancelar antes del inicio; fuera de plazo no hay crédito |
| GET | `/public/bookings/:token/recovery-options?from&to` | Sesiones de la misma actividad, futuras, con lugar y hasta `recoverableUntil` |
| POST | `/public/bookings/:token/recover` | `{ sessionId }` → `201 { booking, manageUrl }` de la nueva reserva (token nuevo, también enviado por email) |

Token inválido → `404`. El teléfono se normaliza a E.164 asumiendo `+54` si no trae código de país.

---

## Procesos en segundo plano (BullMQ)

No son endpoints, pero la API los encola:

| Cola / job | Disparo | Hace |
| --- | --- | --- |
| `sessions.generate` | Diario 03:00 UTC + al crear o editar un schedule | Genera sesiones hasta `weeksAhead` |
| `email.send` | Confirmación, cancelación, invitación, reseteo, mensajes a grupos | Renderiza y envía; actualiza `messageLogs` |
| `reminders.24h` | Al reservar (delay hasta `startAt - 24 h`, `jobId = dedupeKey`) | Envía una sola vez si la reserva sigue confirmada |
| `reminders.sweep` | Cada hora | Reprograma recordatorios que falten en Redis |

---

## Decisiones de detalle

1. **Reservar con un email ya conocido desde el link público**: el flujo público **no pisa** nombre ni teléfono del contacto existente; solo el panel puede cambiarlos. Si los datos enviados difieren, se guardan en `contacts.pendingUpdate` y la ficha muestra un aviso para aceptarlos o descartarlos.
2. **Link de gestión en la respuesta**: `POST /public/businesses/:slug/bookings` y `/recover` devuelven `manageUrl`, además de enviarlo por email.
3. **Tutores y contactos**: el tutor no ve la lista de contactos; solo nombre y teléfono de los alumnos de sus sesiones.
4. **Asistencia**: se puede marcar desde 1 h antes del inicio, sin límite posterior.
