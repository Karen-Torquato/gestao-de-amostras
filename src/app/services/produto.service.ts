import { HttpClient } from '@angular/common/http';
import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, EMPTY, Subscription, catchError, interval, switchMap, tap, throwError } from 'rxjs';
import { Produto, ProdutoAuditoria, ProdutoInput } from '../models/produto';

@Injectable({ providedIn: 'root' })
export class ProdutoService implements OnDestroy {
  readonly produtos$ = new BehaviorSubject<Produto[]>([]);
  private readonly refreshSubscription?: Subscription;

  constructor(private readonly http: HttpClient) {
    if (typeof window !== 'undefined') {
      this.refreshSubscription = interval(15000).pipe(
        switchMap(() => this.loadAll().pipe(catchError(() => {
          console.warn('Não foi possível atualizar os produtos em segundo plano.');
          return EMPTY;
        })))
      ).subscribe();
    }
  }

  ngOnDestroy() {
    this.refreshSubscription?.unsubscribe();
  }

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
