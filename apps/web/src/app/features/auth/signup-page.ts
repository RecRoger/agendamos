import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  type AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  type ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { apiErrorMessage, applyServerErrors } from '../../core/api-error';
import { AuthService } from '../../core/auth/auth.service';

const DEFAULT_TZ = 'America/Argentina/Buenos_Aires';
const ALL_TIMEZONES: string[] =
  typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone')
    : [DEFAULT_TZ];

function detectTimezone(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && ALL_TIMEZONES.includes(tz) ? tz : DEFAULT_TZ;
}

function timezoneValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return ALL_TIMEZONES.includes(control.value) ? null : { timezone: true };
}

@Component({
  selector: 'app-signup-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './signup-page.html',
  styleUrl: './auth-form.scss',
})
export class SignupPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group({
    businessName: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(120)],
    ],
    ownerName: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(120)],
    ],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(10)]],
    timezone: [detectTimezone(), [Validators.required, timezoneValidator]],
  });
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly showPassword = signal(false);

  private readonly tzQuery = toSignal(
    this.form.controls.timezone.valueChanges,
    {
      initialValue: this.form.controls.timezone.value,
    },
  );

  /** Sugerencias de zona horaria (máx. 30) según lo escrito. */
  protected readonly tzOptions = computed(() => {
    const q = this.tzQuery().toLowerCase().replace(/\s+/g, '_');
    const matches = q
      ? ALL_TIMEZONES.filter((tz) => tz.toLowerCase().includes(q))
      : ALL_TIMEZONES;
    return matches.slice(0, 30);
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.auth.signup(this.form.getRawValue());
      await this.router.navigateByUrl('/app');
    } catch (err) {
      if (!applyServerErrors(this.form, err))
        this.error.set(apiErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
