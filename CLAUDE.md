# Agendamos (nombre provisorio)

App web para que talleres y espacios de clases manejen agenda, cupos y avisos en un solo lugar.
Arranca con un taller de cerámica y debe adaptarse a otros rubros.
Primero es un producto de prueba; más adelante se quiere cobrar suscripción.

Responder en español.

## Stack
- Frontend: Angular (panel del taller y reserva pública, primero para celular)
- Backend: NestJS (una sola API)
- Base de datos: MongoDB
- Envíos programados: BullMQ + Redis

## Usuarios
- Dueño/a: gestiona taller, equipo, clases, alumnos y avisos
- Tutor/a: ve sus clases, toma asistencia, escribe a su grupo
- Alumno/a: reserva, cancela o recupera una clase sin crear cuenta

## Alcance del MVP
- Clases únicas y semanales, cupos, calendario
- Link público de reserva, cancelación y recuperación de clase
- Ficha de contacto, grupos, asistencia
- Plantillas con variables, email automático, botón que abre WhatsApp con el texto listo
- Pago marcado a mano

Fuera del MVP: Google Calendar, lista de espera, portal del alumno, WhatsApp automático, cobro online, packs, suscripciones.

## Historias de usuario (en orden)
1. Crear el taller e invitar tutores; cada persona entra con su rol y solo ve su taller
2. Definir actividades con duración y cupo
3. Programar clases semanales; las sesiones aparecen solas en el calendario
4. Reservar desde un link; llega la confirmación y baja el cupo
5. Cancelar o recuperar una clase respetando el plazo del taller
6. Tomar asistencia
7. Escribir a un grupo con una plantilla
8. Recibir un recordatorio 24 h antes, una sola vez

## Modelo inicial (reemplazado por docs/modelo-datos.md)
| Colección | Guarda |
| --- | --- |
| businesses | Nombre, zona horaria, reglas, vocabulario del rubro, plan |
| users | Dueños y tutores, con rol |
| activities | Nombre, duración y cupo por defecto |
| sessions | Fecha, tutor, cupo, lugares ocupados |
| contacts | Alumnos, grupos, consentimiento para mensajes |
| bookings | Inscripción: estado, asistencia, pago |
| templates | Textos con variables |
| messageLogs | Qué se envió, a quién y cuándo |

## Reglas
- Toda colección salvo businesses lleva businessId, y toda consulta filtra por él.
- El businessId sale de la sesión autenticada (o del link público), nunca del cuerpo del pedido.
- Fechas en UTC; se muestran en la zona horaria del taller.
- Reservar descuenta el cupo y crea la inscripción en una misma transacción.
- Índice único por sesión y contacto en bookings.
- MongoDB necesita replica set para transacciones (Atlas ya lo trae).
- Pedir solo los datos personales necesarios y registrar el consentimiento (Ley 25.326).

## Decisiones tomadas
Detalle en docs/modelo-datos.md y docs/api.md (ambos aprobados el 2026-12-10).
- Recurrencia: colección `schedules` (regla) + `sessions` generadas; clases sueltas = sesiones sin `scheduleId`
- Grupos: etiquetas de texto en `contacts.groups`
- Alumno sin cuenta: token por reserva, link `/r/{token}`, se guarda solo el hash
- Recuperación: crédito en la reserva cancelada a tiempo, misma actividad, vence a `recoveryDays` de la clase perdida
- Pagos: estado propio por reserva (pending, partial, paid, waived, refunded), independiente de la clase
- ODM: Mongoose. Auth: email + contraseña, JWT + refresh en cookie httpOnly
- Vocabulario genérico en la app: "negocio" y "sesión" (no "taller" ni "clase"); cada negocio puede personalizar sus palabras con `vocabulary`

## Forma de trabajo
- Primero diseñar y acordar: docs/modelo-datos.md y docs/api.md. No escribir código antes.
- Preguntar las decisiones abiertas de a una, explicando las opciones.
- Dedicación: unas 10 horas semanales; preferir soluciones simples.
