import {
  CdkDrag,
  type CdkDragDrop,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import {
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import type {
  BusinessPageDto,
  GalleryLayout,
  ImageKind,
  PageImage,
} from '@agendamos/shared';
import { startWith } from 'rxjs';
import { apiErrorMessage, applyServerErrors } from '../../core/api-error';
import { AuthService } from '../../core/auth/auth.service';
import {
  GALLERY_MAX,
  PageApi,
  UPLOAD_MAX_BYTES,
} from '../../core/business/page-api';

const LAYOUTS: { value: GalleryLayout; label: string }[] = [
  { value: 'collage', label: 'Collage' },
  { value: 'carousel', label: 'Carrusel' },
];

/** "Mi página": lo que ven los alumnos en el link del negocio. */
@Component({
  selector: 'app-my-page',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatProgressSpinnerModule,
    CdkDropList,
    CdkDrag,
  ],
  templateUrl: './my-page.html',
  styleUrl: './my-page.scss',
})
export class MyPage implements OnInit {
  private readonly api = inject(PageApi);
  private readonly auth = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly layouts = LAYOUTS;
  protected readonly galleryMax = GALLERY_MAX;

  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly slug = signal('');

  protected readonly logo = signal<PageImage | null>(null);
  protected readonly hero = signal<PageImage | null>(null);
  protected readonly gallery = signal<PageImage[]>([]);
  protected readonly layout = signal<GalleryLayout>('collage');
  /** Fotos subiéndose, por tipo (la galería puede tener varias a la vez). */
  protected readonly uploading = signal<Record<ImageKind, number>>({
    logo: 0,
    hero: 0,
    gallery: 0,
  });
  /** Hay cambios sin publicar (fotos u orden; el form tiene su propio dirty). */
  private readonly changed = signal(false);

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    subtitle: new FormControl('', { nonNullable: true }),
    bio: new FormControl('', { nonNullable: true }),
    contact: new FormGroup({
      instagram: new FormControl('', { nonNullable: true }),
      whatsapp: new FormControl('', { nonNullable: true }),
      email: new FormControl('', {
        nonNullable: true,
        validators: [Validators.email],
      }),
    }),
  });

  private readonly value = toSignal(
    this.form.valueChanges.pipe(startWith(this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );

  /** Lugares de la galería con una foto subiéndose. */
  protected readonly uploadSlots = computed(() =>
    Array.from({ length: this.uploading().gallery }, (_, i) => i),
  );
  protected readonly publicUrl = computed(() => `/t/${this.slug()}`);
  protected readonly busy = computed(() => {
    const u = this.uploading();
    return u.logo + u.hero + u.gallery > 0;
  });
  protected readonly preview = computed(() => {
    const v = this.value();
    const c = v.contact ?? {};
    return {
      name: v.name?.trim() || 'Nombre de tu negocio',
      subtitle: v.subtitle?.trim() || 'Tu subtítulo',
      bio: v.bio?.trim() ?? '',
      instagram: !!c.instagram?.trim(),
      whatsapp: !!c.whatsapp?.trim(),
      email: !!c.email?.trim(),
    };
  });
  protected readonly counts = computed(() => ({
    subtitle: this.value().subtitle?.length ?? 0,
    bio: this.value().bio?.length ?? 0,
  }));
  protected readonly galleryLine = computed(() => {
    const n = this.gallery().length;
    if (!n) return 'Sin fotos en la galería';
    const as = this.layout() === 'carousel' ? 'carrusel' : 'collage';
    return `${n} ${n === 1 ? 'foto' : 'fotos'} en ${as}`;
  });

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.apply(await this.api.page());
    } catch (err) {
      this.loadError.set(apiErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  private apply(p: BusinessPageDto): void {
    this.slug.set(p.slug);
    this.logo.set(p.logo);
    this.hero.set(p.hero);
    this.gallery.set(p.gallery);
    this.layout.set(p.galleryLayout);
    this.form.reset({
      name: p.name,
      subtitle: p.subtitle,
      bio: p.bio,
      contact: p.contact,
    });
    this.changed.set(false);
  }

  protected pending(): boolean {
    return this.changed() || this.form.dirty;
  }

  protected setLayout(value: GalleryLayout): void {
    if (value === this.layout()) return;
    this.layout.set(value);
    this.changed.set(true);
  }

  // ---- Fotos ----

  protected async pickSingle(kind: 'logo' | 'hero', ev: Event): Promise<void> {
    const file = takeFiles(ev)[0];
    if (!file) return;
    const img = await this.upload(kind, file);
    if (!img) return;
    (kind === 'logo' ? this.logo : this.hero).set(img);
    this.changed.set(true);
  }

  protected removeSingle(kind: 'logo' | 'hero'): void {
    (kind === 'logo' ? this.logo : this.hero).set(null);
    this.changed.set(true);
  }

  protected async pickGallery(ev: Event): Promise<void> {
    const room = GALLERY_MAX - this.gallery().length - this.uploading().gallery;
    const files = takeFiles(ev);
    if (files.length > room) {
      this.error.set(
        `La galería admite hasta ${GALLERY_MAX} fotos: se agregan las primeras ${Math.max(room, 0)}.`,
      );
    }
    // De a una, para no saturar la conexión del celular.
    for (const file of files.slice(0, Math.max(room, 0))) {
      const img = await this.upload('gallery', file);
      if (img) {
        this.gallery.update((g) => [...g, img]);
        this.changed.set(true);
      }
    }
  }

  protected removeFromGallery(id: string): void {
    this.gallery.update((g) => g.filter((i) => i.id !== id));
    this.changed.set(true);
  }

  protected drop(ev: CdkDragDrop<PageImage[]>): void {
    if (ev.previousIndex === ev.currentIndex) return;
    this.gallery.update((g) => {
      const next = [...g];
      moveItemInArray(next, ev.previousIndex, ev.currentIndex);
      return next;
    });
    this.changed.set(true);
  }

  /** Mueve con el teclado o con botones (alternativa al arrastre). */
  protected move(index: number, delta: number): void {
    const to = index + delta;
    if (to < 0 || to >= this.gallery().length) return;
    this.gallery.update((g) => {
      const next = [...g];
      moveItemInArray(next, index, to);
      return next;
    });
    this.changed.set(true);
  }

  private async upload(kind: ImageKind, file: File): Promise<PageImage | null> {
    if (file.size > UPLOAD_MAX_BYTES) {
      this.error.set(`"${file.name}" pesa más de 10 MB.`);
      return null;
    }
    this.error.set(null);
    this.uploading.update((u) => ({ ...u, [kind]: u[kind] + 1 }));
    try {
      return await this.api.uploadImage(kind, file);
    } catch (err) {
      this.error.set(
        apiErrorMessage(
          err,
          `No pudimos subir "${file.name}". Probá de nuevo.`,
        ),
      );
      return null;
    } finally {
      this.uploading.update((u) => ({ ...u, [kind]: u[kind] - 1 }));
    }
  }

  // ---- Guardar ----

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving() || this.busy()) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    try {
      const saved = await this.api.savePage({
        name: v.name.trim(),
        subtitle: v.subtitle.trim(),
        bio: v.bio.trim(),
        logoId: this.logo()?.id ?? null,
        heroId: this.hero()?.id ?? null,
        gallery: this.gallery().map((i) => i.id),
        galleryLayout: this.layout(),
        contact: {
          instagram: v.contact.instagram.trim(),
          whatsapp: v.contact.whatsapp.trim(),
          email: v.contact.email.trim(),
        },
      });
      this.apply(saved);
      this.auth.renameBusiness(saved.name);
      this.snackBar.open('Cambios publicados', undefined, { duration: 4000 });
    } catch (err) {
      if (!applyServerErrors(this.form, err)) {
        this.error.set(apiErrorMessage(err));
      } else {
        this.error.set('Revisá los campos marcados.');
      }
    } finally {
      this.saving.set(false);
    }
  }
}

/** Archivos elegidos en un <input type=file>; lo vacía para poder repetir. */
function takeFiles(ev: Event): File[] {
  const input = ev.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  return files;
}
