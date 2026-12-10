# Modelo de datos — Agendamos

Estado: **aprobado** (2026-12-10). MongoDB + Mongoose, con replica set (Atlas).

## Decisiones tomadas

| Tema | Decisión |
| --- | --- |
| Recurrencia semanal | Regla (`schedules`) + sesiones reales generadas hacia adelante (`sessions`) |
| Grupos | Etiquetas de texto en `contacts.groups` |
| Alumno sin cuenta | Token aleatorio por reserva, enviado como link; se guarda solo su hash |
| Recuperación | Crédito en la reserva cancelada a tiempo, con vencimiento, para la misma actividad |
| ODM | Mongoose (`@nestjs/mongoose`) |
| Autenticación | Email + contraseña, JWT corto + refresh en cookie httpOnly; invitación y reseteo por link con token |
| Clases sueltas | Sesiones sin `scheduleId`; no generan grupos |
| Datos al reservar | Nombre, email y teléfono obligatorios |
| Pagos | Estado propio en cada reserva, independiente de la fecha y la asistencia; se puede cobrar después de la clase |

## Convenciones

- `_id` es `ObjectId`. Toda colección salvo `businesses` tiene `businessId` y todos sus índices empiezan por `businessId`.
- Un plugin de Mongoose exige `businessId` en toda consulta (`find`, `update`, `delete`, `aggregate`) y falla si falta. El valor sale del JWT o del slug/token del link público, nunca del body.
- Fechas en UTC (`Date`). Las horas "de pared" (ej. `"18:00"` de una regla) se guardan como texto y se convierten con la zona horaria del taller.
- `createdAt` / `updatedAt` automáticos (`timestamps: true`) en todas las colecciones; no se repiten abajo.
- Los tokens (invitación, reseteo, reserva) se guardan como hash SHA-256; el valor en claro solo viaja en el link.
- Borrado: se archiva (`active: false` / `status`) en vez de borrar, salvo datos personales a pedido del titular (ver `contacts`).

## Diagrama

```
businesses 1─┬─< users (owner | tutor)
             ├─< activities 1─┬─< schedules 1─< sessions
             │                └──────────────< sessions (clases sueltas, sin schedule)
             ├─< contacts
             ├─< bookings  >── sessions, contacts
             ├─< templates
             └─< messageLogs >── contacts, bookings?, templates?
```

---

## businesses

| Campo | Tipo | Notas |
| --- | --- | --- |
| name | string | |
| slug | string | Único global. Base del link público: `/t/{slug}` |
| timezone | string | IANA, ej. `America/Argentina/Buenos_Aires` |
| vocabulary | object | Palabras del rubro: `{ activity: "clase", tutor: "profe", student: "alumno", session: "clase" }` |
| rules.cancelHoursBefore | number | Horas mínimas de aviso para cancelar con derecho a recuperar. Default 24 |
| rules.recoveryDays | number | Días de vigencia del crédito de recuperación. Default 30 |
| rules.weeksAhead | number | Semanas de sesiones generadas a futuro. Default 8 |
| rules.bookingCloseHoursBefore | number | Hasta cuántas horas antes se puede reservar. Default 0 |
| contact | object | `{ email, phone, address }` del taller, para plantillas |
| currency | string | ISO 4217, ej. `ARS` |
| plan | object | `{ code: "trial" \| "free" \| ..., trialEndsAt? }`. Sin lógica de cobro en el MVP |

Índices: `{ slug: 1 }` único.

## users

Dueños y tutores. Un usuario pertenece a **un** taller (simplificación del MVP).

| Campo | Tipo | Notas |
| --- | --- | --- |
| businessId | ObjectId | |
| email | string | Minúsculas. Único global |
| name | string | |
| role | `"owner" \| "tutor"` | |
| status | `"invited" \| "active" \| "disabled"` | |
| passwordHash | string? | argon2. Vacío mientras está invitado |
| inviteTokenHash / inviteExpiresAt | string? / Date? | Link para elegir contraseña (48 h) |
| resetTokenHash / resetExpiresAt | string? / Date? | "Olvidé mi contraseña" (1 h) |
| tokenVersion | number | Se incrementa al cambiar contraseña o deshabilitar: invalida los refresh tokens emitidos |
| phone | string? | Opcional |

Índices: `{ email: 1 }` único; `{ businessId: 1, role: 1 }`.

Regla: un taller tiene al menos un `owner` activo.

## activities

| Campo | Tipo | Notas |
| --- | --- | --- |
| businessId | ObjectId | |
| name | string | ej. "Torno", "Modelado a mano" |
| description | string? | Se muestra en la reserva pública |
| durationMin | number | |
| defaultCapacity | number | |
| price | number? | Precio sugerido por clase, en la moneda del taller, como entero en centavos (igual que todos los montos). Se copia a la reserva como `payment.amountDue` |
| color | string? | Para el calendario |
| active | boolean | Archivar en vez de borrar |

Índices: `{ businessId: 1, active: 1 }`.

## schedules (nueva)

La regla de una clase semanal. No se reserva sobre ella sino sobre sus sesiones.

| Campo | Tipo | Notas |
| --- | --- | --- |
| businessId | ObjectId | |
| activityId | ObjectId | |
| tutorId | ObjectId | users |
| weekday | 0–6 | 0 = domingo, en hora del taller |
| startTime | string | `"18:00"`, hora del taller |
| durationMin | number | Copiado de la actividad, editable |
| capacity | number | Copiado de la actividad, editable |
| startsOn | string | `"2027-03-02"`, fecha local de la primera sesión |
| endsOn | string? | Fecha local de la última; vacío = sin fin |
| generatedUntil | Date | Hasta dónde ya se generaron sesiones (UTC) |
| active | boolean | |

Índices: `{ businessId: 1, active: 1 }`.

**Generación.** Un job diario (BullMQ repeatable) busca schedules activos con `generatedUntil < hoy + weeksAhead` y crea las sesiones que faltan, calculando `startAt` en UTC con la zona del taller (respeta horario de verano donde exista). Es idempotente gracias al índice único `{ scheduleId, startAt }` en `sessions`. También se dispara al crear el schedule.

**Editar la regla** (hora, tutor, cupo): se aplica a las sesiones futuras de ese schedule que no fueron editadas a mano (`isException: false`). Si el nuevo cupo es menor que los lugares ya ocupados de alguna sesión, se rechaza el cambio. **Terminar la serie** = poner `endsOn` y cancelar las sesiones posteriores (con aviso y crédito, ver bookings).

## sessions

Cada ocurrencia concreta en el calendario, sea de un schedule o una clase suelta.

**Clases sueltas.** Una clase suelta (ej. un workshop de un sábado) es una sesión con `scheduleId` vacío: se crea directamente, sin regla, con su propia fecha, tutor y cupo. No crea ni exige ningún grupo; los grupos son solo etiquetas en `contacts` y nunca se generan solos, ni para clases sueltas ni para semanales. Se reserva, cancela, recupera y toma asistencia igual que cualquier otra sesión.

| Campo | Tipo | Notas |
| --- | --- | --- |
| businessId | ObjectId | |
| activityId | ObjectId | |
| scheduleId | ObjectId? | Vacío = clase suelta |
| tutorId | ObjectId | |
| startAt / endAt | Date | UTC |
| capacity | number | |
| bookedCount | number | Reservas confirmadas. Nunca supera `capacity` |
| status | `"scheduled" \| "cancelled"` | |
| isException | boolean | `true` si se editó a mano; la regla ya no la pisa |
| note | string? | Aviso visible para alumnos, ej. "traer delantal" |

Índices:
- `{ businessId: 1, startAt: 1 }` — calendario.
- `{ businessId: 1, tutorId: 1, startAt: 1 }` — "mis clases" del tutor.
- `{ scheduleId: 1, startAt: 1 }` único, parcial (`scheduleId` existe) — generación idempotente.
- `{ businessId: 1, activityId: 1, startAt: 1 }` — buscar sesiones para recuperar.

## contacts

Alumnos. Solo los datos necesarios (Ley 25.326).

| Campo | Tipo | Notas |
| --- | --- | --- |
| businessId | ObjectId | |
| name | string | Obligatorio |
| email | string | Obligatorio. Minúsculas. Para confirmación y recordatorio |
| phone | string | Obligatorio. Formato E.164 (`+549...`), para el botón de WhatsApp |
| groups | string[] | Etiquetas, ej. `["Martes 18 h", "Principiantes"]` |
| consent.dataProcessing | object | `{ acceptedAt, textVersion, source }`. Obligatorio para guardar el contacto |
| consent.messages | object? | `{ accepted: boolean, at, textVersion, source }`. Permiso para avisos no transaccionales (plantillas a grupos) |
| notes | string? | Solo visible para el equipo; evitar datos sensibles (salud, etc.) |
| pendingUpdate | object? | `{ name?, phone?, receivedAt }`: datos distintos que llegaron por el link público. El equipo los acepta o descarta |
| anonymizedAt | Date? | Pedido de supresión: se borran nombre, email, teléfono y notas; se conservan reservas para la estadística |

`source`: `"public_booking"` o `"staff"`. `textVersion` identifica el texto de consentimiento que se mostró.

Índices:
- `{ businessId: 1, email: 1 }` único, parcial (sin `anonymizedAt`) — al reservar con un email ya conocido se reutiliza el contacto. Desde el link público no se pisan nombre ni teléfono (cualquiera puede escribir cualquier email): si difieren, van a `pendingUpdate`. Desde el panel sí se actualizan.
- `{ businessId: 1, groups: 1 }` — mensajes a un grupo.
- `{ businessId: 1, name: 1 }` — búsqueda en el panel.

**Grupos como etiquetas.** Para evitar duplicados por tipeo, al guardar se recorta y se compara contra las etiquetas existentes sin mayúsculas ni acentos; si coincide se usa la forma existente. El panel ofrece autocompletar con `distinct("groups")`. Renombrar un grupo es un `updateMany` con `$set: { "groups.$": nuevo }`.

## bookings

Una inscripción de un contacto a una sesión.

| Campo | Tipo | Notas |
| --- | --- | --- |
| businessId | ObjectId | |
| sessionId | ObjectId | |
| contactId | ObjectId | |
| activityId | ObjectId | Copiado de la sesión, para buscar recuperaciones |
| sessionStartAt | Date | Copiado de la sesión, para recordatorios y listados sin join |
| status | `"confirmed" \| "cancelled"` | |
| source | `"public" \| "staff" \| "recovery"` | |
| accessTokenHash | string | Link `/r/{token}` para ver, cancelar o recuperar |
| cancelledAt / cancelledBy | Date? / `"student" \| "staff" \| "session_cancelled"` | |
| cancelledInTime | boolean? | Si respetó `cancelHoursBefore` (siempre `true` si el taller canceló la sesión) |
| recoverableUntil | Date? | Solo si `cancelledInTime`: `sessionStartAt` + `recoveryDays` |
| recoveredByBookingId | ObjectId? | Reserva nueva que usó este crédito |
| recoveredFromBookingId | ObjectId? | En la reserva de recuperación: el crédito que usó |
| attendance | `null \| "present" \| "absent"` | |
| attendanceMarkedBy / At | ObjectId? / Date? | |
| payment.status | `"pending" \| "partial" \| "paid" \| "waived" \| "refunded"` | Ver "Pagos". Default `"pending"` |
| payment.amountDue | number? | Lo que corresponde cobrar. Sale de `activities.price`, editable por reserva (descuentos, precio especial) |
| payment.amountPaid | number | Acumulado cobrado. Default 0 |
| payment.method | string? | Texto libre o lista del taller: "efectivo", "transferencia", "Mercado Pago"... |
| payment.paidAt | Date? | Fecha del último cobro registrado |
| payment.markedBy | ObjectId? | Usuario que registró el último cambio |
| payment.note | string? | ej. "paga a fin de mes", "seña" |

Índices:
- `{ sessionId: 1, contactId: 1 }` único (regla del proyecto). Si alguien cancela y vuelve a reservar la misma sesión, se **reactiva** la reserva existente en vez de insertar otra.
- `{ accessTokenHash: 1 }` único.
- `{ businessId: 1, sessionId: 1, status: 1 }` — lista de la clase y asistencia.
- `{ businessId: 1, contactId: 1, sessionStartAt: -1 }` — historial del alumno.
- `{ businessId: 1, contactId: 1, activityId: 1, recoverableUntil: 1 }` — créditos disponibles.
- `{ businessId: 1, "payment.status": 1, sessionStartAt: 1 }` — "¿quién me debe?": reservas `pending` o `partial`, incluidas clases ya dictadas.
- `{ status: 1, sessionStartAt: 1 }` — job de recordatorios (consulta de sistema, recorre todos los talleres).

### Pagos

El pago es **independiente** de la reserva, de la fecha de la clase y de la asistencia: nunca bloquea reservar ni tomar asistencia, y se puede registrar antes, el mismo día o semanas después de dictada la clase. Todo se marca a mano desde el panel (no hay cobro online en el MVP).

| Estado | Significado |
| --- | --- |
| `pending` | No pagó nada todavía (incluye "paga después de la clase" o "a fin de mes") |
| `partial` | Pagó una parte (`0 < amountPaid < amountDue`), ej. una seña |
| `paid` | Pagado completo |
| `waived` | No se cobra: clase de prueba, cortesía, recuperación |
| `refunded` | Se devolvió lo cobrado (ej. el taller canceló la clase) |

- Al reservar, la reserva nace `pending` con `amountDue = activities.price`. Desde el panel el equipo puede crearla ya en cualquier estado (ej. `paid` si pagó en el momento).
- `partial` y `paid` se pueden calcular solos al cargar `amountPaid`, pero el equipo puede forzar el estado (ej. marcar `paid` sin cargar monto si no se usa precio).
- Cancelar una reserva **no** cambia su pago: si había pagado, el equipo decide si la marca `refunded` o deja el pago para la recuperación.
- No se guarda historial de cobros en el MVP, solo el acumulado y el último cambio. Si hiciera falta (varias cuotas), se agrega un array `payment.entries`.
- Pagos por paquete o abono mensual quedan fuera del MVP (packs/suscripciones); mientras tanto, se marca cada reserva.

### Reservar (una transacción)

1. `sessions.updateOne({ _id, businessId, status: "scheduled", startAt > ahora + bookingCloseHoursBefore, $expr: bookedCount < capacity }, { $inc: { bookedCount: 1 } })`. Si `matchedCount = 0` → sin cupo o cerrada.
2. Validar nombre, email y teléfono (los tres obligatorios). Buscar o crear el contacto por `{ businessId, email }` (sin pisar datos si viene del link público) y registrar consentimiento.
3. Insertar la reserva (o reactivar la cancelada) con un token nuevo.
4. Commit. Después, encolar email de confirmación y el recordatorio de 24 h.

### Cancelar (una transacción)

1. Marcar la reserva `cancelled`, calcular `cancelledInTime` y `recoverableUntil`.
2. `sessions.updateOne({ _id }, { $inc: { bookedCount: -1 } })`.
3. Commit. El recordatorio pendiente se descarta al ejecutarse (verifica `status`).

Una reserva que ya es de recuperación (`source: "recovery"`) **no genera un crédito nuevo** al cancelarse.

### Recuperar (una transacción)

1. Verificar que la reserva origen tenga `recoverableUntil > ahora` y `recoveredByBookingId` vacío, y marcarla con un `updateOne` condicionado a eso (evita usar el crédito dos veces).
2. Reservar la sesión destino (misma `activityId`, futura y dentro de `recoverableUntil`) igual que en "Reservar", con `source: "recovery"` y `recoveredFromBookingId`.
3. Commit.

### Cancelación de una sesión por el taller

Se cancela la sesión y todas sus reservas confirmadas con `cancelledBy: "session_cancelled"`, `cancelledInTime: true` y crédito de recuperación; se encola un aviso a cada alumno.

## templates

| Campo | Tipo | Notas |
| --- | --- | --- |
| businessId | ObjectId | |
| name | string | |
| kind | `"custom" \| "booking_confirmation" \| "booking_cancelled" \| "reminder_24h" \| "session_cancelled"` | Los de sistema se crean al dar de alta el taller y se pueden editar, no borrar |
| channels | `("email" \| "whatsapp")[]` | |
| subject | string? | Solo email |
| body | string | Texto con variables `{{...}}` |
| active | boolean | |

Índices: `{ businessId: 1, kind: 1 }` único parcial (`kind ≠ "custom"`); `{ businessId: 1, active: 1 }`.

Variables (lista cerrada, se validan al guardar):
`{{alumno.nombre}}`, `{{taller.nombre}}`, `{{taller.direccion}}`, `{{actividad.nombre}}`, `{{clase.fecha}}`, `{{clase.hora}}`, `{{tutor.nombre}}`, `{{pago.saldo}}` (`amountDue - amountPaid`, para recordar deudas), `{{link.reserva}}` (link con token), `{{link.taller}}` (reserva pública).
Las fechas se formatean en la zona horaria y con el vocabulario del taller.

## messageLogs

Qué se envió, a quién y cuándo. También garantiza el "una sola vez".

| Campo | Tipo | Notas |
| --- | --- | --- |
| businessId | ObjectId | |
| contactId | ObjectId | |
| bookingId / sessionId | ObjectId? | Según el mensaje |
| templateId | ObjectId? | |
| kind | string | Igual que `templates.kind` |
| channel | `"email" \| "whatsapp_link"` | `whatsapp_link` = se abrió el botón; no se puede confirmar el envío |
| to | string | Email o teléfono usado |
| subject | string? | Asunto ya renderizado. El cuerpo no se guarda (minimizar datos) |
| status | `"queued" \| "sent" \| "failed" \| "skipped"` | `skipped`: reserva cancelada o sin consentimiento al momento de enviar |
| providerMessageId / error | string? | |
| sentBy | ObjectId? | Usuario; vacío = sistema |
| sentAt | Date? | |
| dedupeKey | string? | ej. `reminder_24h:{bookingId}` |

Índices:
- `{ dedupeKey: 1 }` único, parcial (existe) — un segundo intento de recordatorio falla al insertar y no se manda.
- `{ businessId: 1, contactId: 1, createdAt: -1 }` — historial del alumno.
- `{ businessId: 1, createdAt: -1 }`.

**Recordatorio 24 h.** Al reservar se encola un job BullMQ con delay hasta `sessionStartAt - 24 h` y `jobId = dedupeKey`. Al ejecutarse: inserta el log con `dedupeKey` (si ya existe, termina), relee la reserva (si está cancelada → `skipped`) y envía. Si la reserva se hace con menos de 24 h de anticipación, no se programa recordatorio. Un job diario de respaldo busca reservas sin recordatorio por si Redis perdió jobs.

---

## Decisiones de detalle

1. **Vigencia del crédito**: `recoveryDays` cuenta desde la fecha de la clase perdida.
2. **Recuperar una recuperación**: cancelar una reserva de recuperación pierde el crédito.
3. **Un usuario en varios talleres**: descartado en el MVP (email único global). Si hiciera falta, se agrega una colección `memberships`.
4. **Recuperación en otra actividad**: solo la misma actividad.
5. **Pago al recuperar**: la reserva de recuperación nace con `payment.status: "waived"` y nota "recupera clase del {fecha}"; el pago corresponde a la original.
