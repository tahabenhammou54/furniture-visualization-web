import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, firstValueFrom, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import {
  FurnitureAsset,
  Scan,
  ScanEdits,
  ScanQuota,
  ScanRenderResponse,
} from '../models/scan.model';

@Injectable({ providedIn: 'root' })
export class ScanService {
  private readonly api = `${environment.apiUrl}/scan`;

  constructor(private http: HttpClient, private auth: AuthService) {}

  quota(): Observable<ScanQuota> {
    return this.http.get<ScanQuota>(`${this.api}/quota`);
  }

  list(): Observable<Scan[]> {
    return this.http.get<Scan[]>(this.api);
  }

  get(id: string): Observable<Scan> {
    return this.http.get<Scan>(`${this.api}/${id}`);
  }

  rename(id: string, name: string): Observable<Scan> {
    return this.http.patch<Scan>(`${this.api}/${id}`, { name });
  }

  remove(id: string): Observable<{ ok: boolean }> {
    return this.http.delete<{ ok: boolean }>(`${this.api}/${id}`);
  }

  saveEdits(id: string, edits: ScanEdits): Observable<{ ok: boolean; savedAt: string }> {
    return this.http.put<{ ok: boolean; savedAt: string }>(`${this.api}/${id}/edits`, { edits });
  }

  /**
   * Full upload flow: create scan → PUT the video directly to R2 (presigned, with progress) → start job.
   * The PUT uses XHR on purpose: it must NOT go through the auth interceptor (an Authorization
   * header would break the presigned signature).
   */
  async uploadAndStart(file: Blob, name: string, onProgress: (fraction: number) => void): Promise<Scan> {
    const contentType = normalizeVideoType(file.type);
    const { scan, uploadUrl } = await firstValueFrom(
      this.http.post<{ scan: Scan; uploadUrl: string }>(this.api, {
        name,
        contentType,
        sizeBytes: file.size,
      }),
    );
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', uploadUrl);
      xhr.setRequestHeader('Content-Type', contentType);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
      xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
      xhr.send(file);
    });
    onProgress(1);
    return firstValueFrom(this.http.post<Scan>(`${this.api}/${scan._id}/start`, {}));
  }

  /** One room photo → 3D room (built on the server in ~20 s; poll like a video scan). */
  createFromPhoto(photo: File, name: string): Observable<Scan> {
    const fd = new FormData();
    fd.append('photo', photo);
    fd.append('name', name);
    return this.http.post<Scan>(`${this.api}/photo`, fd);
  }

  retry(id: string): Observable<Scan> {
    return this.http.post<Scan>(`${this.api}/${id}/start`, {});
  }

  render(id: string, view: Blob, style?: string, notes?: string): Observable<ScanRenderResponse> {
    const fd = new FormData();
    fd.append('view', view, 'view.jpg');
    if (style) fd.append('style', style);
    if (notes) fd.append('notes', notes);
    return this.http
      .post<ScanRenderResponse>(`${this.api}/${id}/render`, fd)
      .pipe(tap(() => this.auth.refreshUser()));
  }

  // ── Photo → 3D furniture ─────────────────────────────────
  createFurniture(image: File, name: string, widthCm: number, heightCm?: number, depthCm?: number): Observable<FurnitureAsset> {
    const fd = new FormData();
    fd.append('image', image);
    fd.append('name', name);
    fd.append('widthCm', String(widthCm));
    if (heightCm) fd.append('heightCm', String(heightCm));
    if (depthCm) fd.append('depthCm', String(depthCm));
    return this.http.post<FurnitureAsset>(`${this.api}/furniture`, fd);
  }

  listFurniture(): Observable<FurnitureAsset[]> {
    return this.http.get<FurnitureAsset[]>(`${this.api}/furniture`);
  }

  getFurniture(id: string): Observable<FurnitureAsset> {
    return this.http.get<FurnitureAsset>(`${this.api}/furniture/${id}`);
  }

  deleteFurniture(id: string): Observable<{ ok: boolean }> {
    return this.http.delete<{ ok: boolean }>(`${this.api}/furniture/${id}`);
  }
}

/** Browsers report odd/empty types for some recordings (e.g. "video/webm;codecs=vp9"). */
export function normalizeVideoType(type: string): string {
  const t = (type || '').split(';')[0].trim().toLowerCase();
  if (t === 'video/mp4' || t === 'video/quicktime' || t === 'video/webm' || t === 'video/x-matroska') return t;
  if (t === 'video/mov') return 'video/quicktime';
  return 'video/mp4';
}
