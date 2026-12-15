import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

interface Step {
  icon: string;
  title: string;
  text: string;
}

interface SampleClass {
  when: string;
  name: string;
  free: number;
}

/** Presentación de Agendamos para negocios que dan sesiones con cupo. */
@Component({
  selector: 'app-landing-page',
  imports: [RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './landing-page.html',
  styleUrl: './landing-page.scss',
})
export class LandingPage {
  protected readonly auth = inject(AuthService);

  /** Ejemplo ilustrativo del hero (no son datos reales). */
  protected readonly sample: SampleClass[] = [
    { when: '10:00 – 12:00', name: 'Yoga inicial', free: 2 },
    { when: '18:30 – 20:30', name: 'Cerámica en torno', free: 2 },
    { when: 'Martes · 19:00', name: 'Inglés conversación', free: 0 },
  ];

  protected readonly steps: Step[] = [
    {
      icon: 'calendar_today',
      title: 'Armá tu agenda',
      text: 'Cargá tus actividades, horarios y cupos. Las sesiones semanales se repiten solas en el calendario.',
    },
    {
      icon: 'link',
      title: 'Compartí tu link',
      text: 'Tus alumnos reservan, cancelan o recuperan una sesión desde el celular, sin crear una cuenta.',
    },
    {
      icon: 'notifications',
      title: 'Avisá sin esfuerzo',
      text: 'Confirmaciones y recordatorios por email, y mensajes a un grupo con plantillas listas.',
    },
  ];

  protected readonly trades = [
    'Cerámica',
    'Pintura y dibujo',
    'Yoga y pilates',
    'Idiomas',
    'Música',
    'Apoyo escolar',
    'Costura',
    'Fotografía',
  ];
}
