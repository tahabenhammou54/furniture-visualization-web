import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Apartment, ApartmentDesign, ApartmentMedia, TourQuota } from '../models/apartment.model';

/** 3D Home Tour: floor plan + room photos → whole 3D apartment. */
@Injectable({ providedIn: 'root' })
export class ApartmentService {
  private readonly api = `${environment.apiUrl}/apartment`;

  constructor(private http: HttpClient) {}

  quota(): Observable<TourQuota> {
    return this.http.get<TourQuota>(`${this.api}/quota`);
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

  /**
   * Starts reading the furniture on the plan and in the photos of a tour built before that was done. The answer
   * has `scanning: true`; poll get() until it is false, then spec.detected holds what was found.
   */
  scan(id: string): Observable<Apartment> {
    return this.http.post<Apartment>(`${this.api}/${id}/scan`, {});
  }

  /**
   * Reads the stored plan and photos again with the current, more exact reading and builds the home anew. The
   * answer has `rereading: true`; poll get() until it is false. Free, once for each version of the reading.
   */
  reread(id: string): Observable<Apartment> {
    return this.http.post<Apartment>(`${this.api}/${id}/reread`, {});
  }

  saveDesign(id: string, design: ApartmentDesign): Observable<{ ok: boolean; savedAt: string }> {
    return this.http.put<{ ok: boolean; savedAt: string }>(`${this.api}/${id}/design`, { design });
  }

  /**
   * Reports a tour's AI-made content (the app stores require a way to flag it without leaving the app).
   * It goes to the same reports list as the image tools; `imageUrl` names the tour because that field is required.
   */
  report(id: string, reason: string, details: string | undefined, userId: string | undefined): Observable<{ id: string; status: string }> {
    return this.http.post<{ id: string; status: string }>(`${environment.apiUrl}/reports`, {
      userId, generationId: id, imageUrl: `home-tour:${id}`, reason, details,
    });
  }

  remove(id: string): Observable<{ ok: boolean }> {
    return this.http.delete<{ ok: boolean }>(`${this.api}/${id}`);
  }
}
