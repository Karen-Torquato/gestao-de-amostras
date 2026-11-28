import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, catchError, tap, throwError } from 'rxjs';
import { Medico, MedicoEstoqueResumo } from '../models/admin';

@Injectable({ providedIn: 'root' })
export class AdminService {
  readonly medicos$ = new BehaviorSubject<Medico[]>([]);

  constructor(private readonly http: HttpClient) {}

  loadMedicos() {
    return this.http.get<Medico[]>('/api/medicos').pipe(
      tap((items) => this.medicos$.next(items ?? [])),
      catchError((error) => throwError(() => error))
    );
  }

  saveMedico(payload: Medico) {
    if (payload.id != null) {
      return this.http.put<Medico>(`/api/medicos/${payload.id}`, payload).pipe(
        tap((saved) => this.replaceMedico(saved)),
        catchError((error) => throwError(() => error))
      );
    }

    return this.http.post<Medico>('/api/medicos', payload).pipe(
      tap((saved) => this.medicos$.next([...this.medicos$.value, saved])),
      catchError((error) => throwError(() => error))
    );
  }

  deleteMedico(id: number) {
    return this.http.delete<void>(`/api/medicos/${id}`).pipe(
      tap(() =>
        this.medicos$.next(
          this.medicos$.value.map((item) => (item.id === id ? { ...item, ativo: false } : item))
        )
      ),
      catchError((error) => throwError(() => error))
    );
  }

  hardDeleteMedico(id: number) {
    return this.http.delete<void>(`/api/medicos/${id}/definitivo`).pipe(
      tap(() => this.medicos$.next(this.medicos$.value.filter((item) => item.id !== id))),
      catchError((error) => throwError(() => error))
    );
  }

  loadMedicoEstoque(id: number) {
    return this.http.get<MedicoEstoqueResumo[]>(`/api/medicos/${id}/estoque`).pipe(
      catchError((error) => throwError(() => error))
    );
  }

  ajustarMedicoEstoque(id: number, payload: { produtoId: number; delta: number; estoqueMinimo?: number }) {
    return this.http.post<MedicoEstoqueResumo>(`/api/medicos/${id}/estoque`, payload).pipe(
      catchError((error) => throwError(() => error))
    );
  }

  private replaceMedico(saved: Medico) {
    const current = this.medicos$.value;
    this.medicos$.next(current.map((item) => (item.id === saved.id ? saved : item)));
  }

}
