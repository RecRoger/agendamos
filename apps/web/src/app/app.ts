import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterOutlet } from '@angular/router';
import type { HealthResponse } from '@agendamos/shared';

type HealthState = { state: 'loading' | 'ok' | 'error' };

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly http = inject(HttpClient);
  protected readonly health = signal<HealthState>({ state: 'loading' });

  constructor() {
    this.http.get<HealthResponse>('/api/v1/health').subscribe({
      next: (res) =>
        this.health.set({ state: res.status === 'ok' ? 'ok' : 'error' }),
      error: () => this.health.set({ state: 'error' }),
    });
  }
}
