import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, catchError, tap, throwError } from 'rxjs';
import { Produto, ProdutoAuditoria, ProdutoInput } from '../models/produto';

@Injectable({ providedIn: 'root' })
export class ProdutoService {
  readonly produtos$ = new BehaviorSubject<Produto[]>([]);

  constructor(private readonly http: HttpClient) {}

  loadAll() {
    return this.http.get<Produto[]>('/api/produtos').pipe(
      tap((items) => this.produtos$.next(items ?? [])),
      catchError((error) => throwError(() => error))
    );
  }

  create(payload: ProdutoInput) {
    return this.http.post<Produto>('/api/produtos', payload).pipe(
      tap((novo) => this.produtos$.next([...this.produtos$.value, novo])),
      catchError((error) => throwError(() => error))
    );
  }

  update(id: number, payload: Partial<ProdutoInput>) {
    return this.http.put<Produto>(`/api/produtos/${id}`, payload).pipe(
      tap((atualizado) => {
        const current = this.produtos$.value;
        this.produtos$.next(current.map((item) => (item.id === atualizado.id ? atualizado : item)));
      }),
      catchError((error) => throwError(() => error))
    );
  }

  ajustarEstoque(id: number, delta: number) {
    return this.http.post<Produto>(`/api/produtos/${id}/ajustar-estoque`, { delta }).pipe(
      tap((atualizado) => {
        const current = this.produtos$.value;
        this.produtos$.next(current.map((item) => (item.id === atualizado.id ? atualizado : item)));
      }),
      catchError((error) => throwError(() => error))
    );
  }

  listarAuditoria(id: number) {
    return this.http.get<ProdutoAuditoria[]>(`/api/produtos/${id}/auditoria`).pipe(
      catchError((error) => throwError(() => error))
    );
  }
}
