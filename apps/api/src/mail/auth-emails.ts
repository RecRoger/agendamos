import type { EmailJob } from './queues.js';

// Emails internos de autenticación. Los avisos a alumnos usan `templates`.

export function invitationEmail(p: {
  to: string;
  name: string;
  businessName: string;
  role: 'owner' | 'tutor';
  link: string;
}): EmailJob {
  const rol = p.role === 'owner' ? 'dueño/a' : 'tutor/a';
  return {
    to: p.to,
    subject: `Te invitaron a ${p.businessName} en Agendamos`,
    text: [
      `Hola ${p.name}:`,
      '',
      `Te invitaron a sumarte a ${p.businessName} como ${rol}.`,
      'Para aceptar, entrá a este link y elegí tu contraseña (vence en 48 horas):',
      '',
      p.link,
      '',
      'Si no esperabas esta invitación, ignorá este email.',
    ].join('\n'),
  };
}

export function passwordResetEmail(p: {
  to: string;
  name: string;
  link: string;
}): EmailJob {
  return {
    to: p.to,
    subject: 'Restablecer tu contraseña de Agendamos',
    text: [
      `Hola ${p.name}:`,
      '',
      'Para elegir una contraseña nueva, entrá a este link (vence en 1 hora):',
      '',
      p.link,
      '',
      'Si no lo pediste, ignorá este email: tu contraseña sigue igual.',
    ].join('\n'),
  };
}
