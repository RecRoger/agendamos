import { Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core/auth/auth.service';

interface NextStep {
  icon: string;
  title: string;
  text: string;
}

/** Inicio del panel del negocio. */
@Component({
  selector: 'app-home-page',
  imports: [MatIconModule],
  template: `
    <section class="page home">
      <header class="head">
        <div>
          <h1>Hola, {{ firstName() }}</h1>
          <p class="muted">
            {{ auth.business()?.name }} ·
            {{
              auth.user()?.role === 'owner'
                ? 'Dueño/a'
                : (auth.business()?.vocabulary?.tutor ?? 'Tutor/a')
            }}
          </p>
        </div>
      </header>

      <section class="glass steps-card" aria-labelledby="next-title">
        <h2 id="next-title">Próximos pasos</h2>
        <ul class="steps">
          @for (step of nextSteps; track step.title) {
            <li class="step">
              <span class="icon-tile"
                ><mat-icon aria-hidden="true">{{ step.icon }}</mat-icon></span
              >
              <div class="step-body">
                <div class="step-title">
                  {{ step.title }} <span class="soon">Próximamente</span>
                </div>
                <p class="muted">{{ step.text }}</p>
              </div>
            </li>
          }
        </ul>
      </section>
    </section>
  `,
  styles: `
    .home {
      display: flex;
      flex-direction: column;
      gap: 24px;
      @media (min-width: 1024px) {
        padding: 24px 0;
      }
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      h1 {
        font-size: 30px;
        @media (min-width: 768px) {
          font-size: 34px;
        }
      }
    }
    .steps-card {
      border-radius: 24px;
      padding: 16px;
      @media (min-width: 768px) {
        padding: 24px;
      }
      h2 {
        font-size: 20px;
        margin-bottom: 16px;
      }
    }
    .steps {
      margin: 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: 12px;
      @media (min-width: 768px) {
        grid-template-columns: repeat(2, 1fr);
      }
    }
    .step {
      display: flex;
      gap: 14px;
      align-items: flex-start;
      padding: 16px;
      border-radius: 18px;
      background: rgba(255, 255, 255, 0.72);
      border: 1px solid rgba(255, 255, 255, 0.95);
    }
    .step-title {
      font-size: 17px;
      font-weight: 700;
      margin-bottom: 2px;
    }
    .soon {
      font-size: 12px;
      font-weight: 600;
      color: var(--ag-text-soft);
      margin-left: 4px;
    }
    .step-body p {
      font-size: 15px;
    }
  `,
})
export class HomePage {
  protected readonly auth = inject(AuthService);

  protected readonly firstName = computed(
    () => this.auth.user()?.name.split(' ')[0] ?? '',
  );

  protected readonly trialDaysLeft = computed(() => {
    const plan = this.auth.business()?.plan;
    if (plan?.code !== 'trial' || !plan.trialEndsAt) return null;
    const days = Math.ceil(
      (Date.parse(plan.trialEndsAt) - Date.now()) / 86_400_000,
    );
    return days > 0 ? days : null;
  });

  protected readonly nextSteps: NextStep[] = [
    {
      icon: 'group_add',
      title: 'Invitá a tu equipo',
      text: 'Sumá a quienes dan sesiones para que vean su agenda y tomen asistencia.',
    },
    {
      icon: 'grid_view',
      title: 'Cargá tus actividades',
      text: 'Definí duración y cupo de cada actividad (yoga, cerámica, inglés...).',
    },
    {
      icon: 'calendar_today',
      title: 'Armá el calendario',
      text: 'Programá sesiones semanales o sueltas; las fechas aparecen solas.',
    },
    {
      icon: 'link',
      title: 'Compartí tu link de reservas',
      text: 'Tus alumnos reservan, cancelan y recuperan sin crear cuenta.',
    },
  ];
}
