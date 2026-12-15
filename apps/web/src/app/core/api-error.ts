import { HttpErrorResponse } from '@angular/common/http';
import type { AbstractControl, FormGroup } from '@angular/forms';
import type { ApiError } from '@agendamos/shared';

/** Mensaje para mostrar a partir de un error de la API (formato `ApiError`). */
export function apiErrorMessage(
  err: unknown,
  fallback = 'Algo salió mal. Probá de nuevo.',
): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'No hay conexión con el servidor.';
    const body = err.error as Partial<ApiError> | null;
    if (body?.error?.message) return body.error.message;
  }
  return fallback;
}

export function apiErrorCode(err: unknown): string | undefined {
  if (err instanceof HttpErrorResponse) {
    return (err.error as Partial<ApiError> | null)?.error?.code;
  }
  return undefined;
}

/**
 * Marca en el formulario los campos que la API rechazó (VALIDATION_ERROR).
 * Devuelve true si marcó alguno.
 */
export function applyServerErrors(form: FormGroup, err: unknown): boolean {
  if (!(err instanceof HttpErrorResponse)) return false;
  const fields = (err.error as Partial<ApiError> | null)?.error?.details?.[
    'fields'
  ];
  if (!Array.isArray(fields)) return false;
  let applied = false;
  for (const f of fields as { path: string; message: string }[]) {
    const control: AbstractControl | null = form.get(f.path);
    if (control) {
      control.setErrors({ server: f.message });
      control.markAsTouched();
      applied = true;
    }
  }
  return applied;
}
