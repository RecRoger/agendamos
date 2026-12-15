import type { Template } from '../database/models.js';

type SeedTemplate = Pick<
  Template,
  'name' | 'kind' | 'channels' | 'subject' | 'body'
>;

/** Plantillas de sistema que se crean al dar de alta un negocio. Editables, no borrables. */
export const DEFAULT_TEMPLATES: SeedTemplate[] = [
  {
    kind: 'booking_confirmation',
    name: 'Confirmación de reserva',
    channels: ['email', 'whatsapp'],
    subject: 'Reserva confirmada: {{actividad.nombre}} el {{sesion.fecha}}',
    body: [
      'Hola {{alumno.nombre}}:',
      '',
      'Tu lugar en {{actividad.nombre}} está confirmado para el {{sesion.fecha}} a las {{sesion.hora}}.',
      'Dirección: {{negocio.direccion}}',
      '',
      'Para cancelar o cambiar de sesión: {{link.reserva}}',
      '',
      '{{negocio.nombre}}',
    ].join('\n'),
  },
  {
    kind: 'booking_cancelled',
    name: 'Reserva cancelada',
    channels: ['email'],
    subject: 'Cancelaste tu sesión de {{actividad.nombre}}',
    body: [
      'Hola {{alumno.nombre}}:',
      '',
      'Cancelamos tu lugar en {{actividad.nombre}} del {{sesion.fecha}} a las {{sesion.hora}}.',
      'Si tenés una sesión para recuperar, podés elegirla acá: {{link.reserva}}',
      '',
      '{{negocio.nombre}}',
    ].join('\n'),
  },
  {
    kind: 'reminder_24h',
    name: 'Recordatorio 24 h antes',
    channels: ['email', 'whatsapp'],
    subject: 'Mañana: {{actividad.nombre}} a las {{sesion.hora}}',
    body: [
      'Hola {{alumno.nombre}}:',
      '',
      'Te esperamos mañana {{sesion.fecha}} a las {{sesion.hora}} en {{actividad.nombre}}.',
      'Si no podés venir, avisanos desde acá: {{link.reserva}}',
      '',
      '{{negocio.nombre}}',
    ].join('\n'),
  },
  {
    kind: 'session_cancelled',
    name: 'Sesión cancelada por el negocio',
    channels: ['email', 'whatsapp'],
    subject:
      'Se suspendió la sesión de {{actividad.nombre}} del {{sesion.fecha}}',
    body: [
      'Hola {{alumno.nombre}}:',
      '',
      'Tuvimos que suspender {{actividad.nombre}} del {{sesion.fecha}} a las {{sesion.hora}}. Disculpá las molestias.',
      'Podés elegir otra fecha para recuperarla: {{link.reserva}}',
      '',
      '{{negocio.nombre}}',
    ].join('\n'),
  },
];
