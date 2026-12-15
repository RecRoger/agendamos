import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  BusinessPageDto,
  BusinessPageInput,
  ImageKind,
  PageImage,
  PublicActivity,
  PublicBusiness,
} from '@agendamos/shared';
import { firstValueFrom } from 'rxjs';
import { API } from '../auth/auth.service';

/** Máximo de fotos en la galería (igual que la API). */
export const GALLERY_MAX = 12;
/** Peso máximo de una foto antes de procesarla (igual que la API). */
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

/** "Mi página" (panel) y la página pública del negocio. */
@Injectable({ providedIn: 'root' })
export class PageApi {
  private readonly http = inject(HttpClient);

  page(): Promise<BusinessPageDto> {
    return firstValueFrom(
      this.http.get<BusinessPageDto>(`${API}/business/page`),
    );
  }

  savePage(body: BusinessPageInput): Promise<BusinessPageDto> {
    return firstValueFrom(
      this.http.put<BusinessPageDto>(`${API}/business/page`, body),
    );
  }

  uploadImage(kind: ImageKind, file: File): Promise<PageImage> {
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', file);
    return firstValueFrom(
      this.http.post<PageImage>(`${API}/business/images`, form),
    );
  }

  publicBusiness(slug: string): Promise<PublicBusiness> {
    return firstValueFrom(
      this.http.get<PublicBusiness>(`${API}/public/businesses/${slug}`),
    );
  }

  async publicActivities(slug: string): Promise<PublicActivity[]> {
    const res = await firstValueFrom(
      this.http.get<{ items: PublicActivity[] }>(
        `${API}/public/businesses/${slug}/activities`,
      ),
    );
    return res.items;
  }
}
