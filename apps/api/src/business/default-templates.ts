import type { Template } from '../database/models.js';

type SeedTemplate = Pick<Template, 'name' | 'kind' | 'channels' | 'subject' | 'body'>;

/** Plantillas de sistema que se crean al dar de alta un taller. Editables, no borrables. */
export const DEFAULT_TEMPLATES: SeedTemplate[] = [
  {
    kind: 'booking_confirmation',
    name: 'Confirmación de reserva',
    channels: ['email', 'whatsapp'],
    subject: 'Reserva confirmada: {{actividad.nombre}} el {{clase.fecha}}',
    body: [
      'Hola {{alumno.nombre}}:',
      '',
      'Tu lugar en {{actividad.nombre}} está confirmado para el {{clase.fecha}} a las {{clase.hora}}.',
      'Dirección: {{taller.direccion}}',
      '',
      'Para cancelar o cambiar de clase: {{link.reserva}}',
      '',
      '{{taller.nombre}}',
    ].join('\n'),
  },
  {
    kind: 'booking_cancelled',
    name: 'Reserva cancelada',
    channels: ['email'],
    subject: 'Cancelaste tu clase de {{actividad.nombre}}',
    body: [
      'Hola {{alumno.nombre}}:',
      '',
      'Cancelamos tu lugar en {{actividad.nombre}} del {{clase.fecha}} a las {{clase.hora}}.',
      'Si tenés una clase para recuperar, podés elegirla acá: {{link.reserva}}',
      '',
      '{{taller.nombre}}',
    ].join('\n'),
  },
  {
    kind: 'reminder_24h',
    name: 'Recordatorio 24 h antes',
    channels: ['email', 'whatsapp'],
    subject: 'Mañana: {{actividad.nombre}} a las {{clase.hora}}',
    body: [
      'Hola {{alumno.nombre}}:',
      '',
      'Te esperamos mañana {{clase.fecha}} a las {{clase.hora}} en {{actividad.nombre}}.',
      'Si no podés venir, avisanos desde acá: {{link.reserva}}',
      '',
      '{{taller.nombre}}',
    ].join('\n'),
  },
  {
    kind: 'session_cancelled',
    name: 'Clase cancelada por el taller',
    channels: ['email', 'whatsapp'],
    subject: 'Se suspendió la clase de {{actividad.nombre}} del {{clase.fecha}}',
    body: [
      'Hola {{alumno.nombre}}:',
      '',
      'Tuvimos que suspender {{actividad.nombre}} del {{clase.fecha}} a las {{clase.hora}}. Disculpá las molestias.',
      'Podés elegir otra fecha para recuperarla: {{link.reserva}}',
      '',
      '{{taller.nombre}}',
    ].join('\n'),
  },
];
