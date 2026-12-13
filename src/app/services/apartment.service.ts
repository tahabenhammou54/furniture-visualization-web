import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Apartment, ApartmentDesign, ApartmentMedia } from '../models/apartment.model';

/** "Demo three.js" (internal): floor plan + room photos → whole 3D apartment. */
@Injectable({ providedIn: 'root' })
export class ApartmentService {
  private readonly api = `${environment.apiUrl}/apartment`;

  constructor(private http: HttpClient) {}

  access(): Observable<{ allowed: boolean }> {
    return this.http.get<{ allowed: boolean }>(`${this.api}/access`);
  }

  create(plan: File, photos: File[], name: string, areaM2: number | null): Observable<Apartment> {
    const fd = new FormData();
    fd.append('plan', plan);
    for (const p of photos) fd.append('photos', p);
    fd.append('name', name);
    if (areaM2) fd.append('areaM2', String(areaM2));
    return this.http.post<Apartment>(this.api, fd);
  }

  list(): Observable<Apartment[]> {
    return this.http.get<Apartment[]>(this.api);
  }

  get(id: string): Observable<Apartment> {
    return this.http.get<Apartment>(`${this.api}/${id}`);
  }

  media(id: string): Observable<ApartmentMedia> {
    return this.http.get<ApartmentMedia>(`${this.api}/${id}/media`);
  }

  rebuild(id: string): Observable<Apartment> {
    return this.http.post<Apartment>(`${this.api}/${id}/rebuild`, {});
  }

  saveDesign(id: string, design: ApartmentDesign): Observable<{ ok: boolean; savedAt: string }> {
    return this.http.put<{ ok: boolean; savedAt: string }>(`${this.api}/${id}/design`, { design });
  }

  remove(id: string): Observable<{ ok: boolean }> {
    return this.http.delete<{ ok: boolean }>(`${this.api}/${id}`);
  }
}
