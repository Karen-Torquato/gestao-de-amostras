import { HttpClient } from '@angular/common/http';
import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, EMPTY, Subscription, catchError, interval, startWith, switchMap, tap, throwError } from 'rxjs';
import { EstoqueSnapshot, MovimentoEstoque } from '../models/estoque';

interface EstoqueSyncEvent {
  origin: string;
  timestamp: number;
  reason: 'movimentacao' | 'paciente';
}

@Injectable({ providedIn: 'root' })
export class EstoqueService implements OnDestroy {
  readonly totalKits$ = new BehaviorSubject<number>(0);
  readonly historico$ = new BehaviorSubject<MovimentoEstoque[]>([]);
  private readonly autoRefreshMs = 15000;
  private readonly syncChannelName = 'amostras-estoque-sync';
  private readonly syncOrigin = this.generateSyncOrigin();
  private readonly syncChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(this.syncChannelName) : undefined;
  private refreshSubscription?: Subscription;

  constructor(private readonly http: HttpClient) {
    this.setupCrossTabSync();
    this.setupAutoRefresh();
  }

  ngOnDestroy() {
    this.refreshSubscription?.unsubscribe();
    this.syncChannel?.close();
  }

  loadEstoque() {
    return this.http.get<EstoqueSnapshot>('/api/estoque').pipe(
      tap((snapshot) => {
        this.totalKits$.next(snapshot.totalKits);
        this.historico$.next(snapshot.historico ?? []);
      }),
      catchError((error) => throwError(() => error))
    );
  }

  movimentar(payload: { produtoId: number; tipo: 'ENTRADA' | 'SAIDA'; quantidade: number; motivo: string }) {
    return this.http.post<EstoqueSnapshot>('/api/estoque/movimentar', payload).pipe(
      tap((snapshot) => {
        this.totalKits$.next(snapshot.totalKits);
        this.historico$.next(snapshot.historico ?? []);
        this.broadcastSync('movimentacao');
      }),
      catchError((error) => throwError(() => error))
    );
  }

  refreshAfterPatientChange() {
    return this.http.get<EstoqueSnapshot>('/api/estoque').pipe(
      tap((snapshot) => {
        this.totalKits$.next(snapshot.totalKits);
        this.historico$.next(snapshot.historico ?? []);
        this.broadcastSync('paciente');
      }),
      catchError((error) => throwError(() => error))
    );
  }

  private setupCrossTabSync() {
    if (typeof window === 'undefined') {
      return;
    }

    if (this.syncChannel) {
      this.syncChannel.onmessage = (event: MessageEvent<EstoqueSyncEvent>) => {
        if (!event.data || event.data.origin === this.syncOrigin) {
          return;
        }
        this.refreshFromRemoteSync();
      };
    }

  }

  private setupAutoRefresh() {
    if (typeof window === 'undefined') {
      return;
    }

    this.refreshSubscription = interval(this.autoRefreshMs)
      .pipe(
        startWith(0),
        switchMap(() => this.http.get<EstoqueSnapshot>('/api/estoque').pipe(catchError(() => {
          console.warn('Não foi possível atualizar o estoque em segundo plano.');
          return EMPTY;
        })))
      )
      .subscribe((snapshot) => {
        this.totalKits$.next(snapshot.totalKits);
        this.historico$.next(snapshot.historico ?? []);
      });
  }

  private refreshFromRemoteSync() {
    this.http
      .get<EstoqueSnapshot>('/api/estoque')
      .pipe(catchError((error) => throwError(() => error)))
      .subscribe({
        next: (snapshot) => {
          this.totalKits$.next(snapshot.totalKits);
          this.historico$.next(snapshot.historico ?? []);
        },
        error: () => console.warn('Não foi possível sincronizar o estoque entre abas.')
      });
  }

  private broadcastSync(reason: EstoqueSyncEvent['reason']) {
    if (typeof window === 'undefined') {
      return;
    }

    const payload: EstoqueSyncEvent = {
      origin: this.syncOrigin,
      timestamp: Date.now(),
      reason
    };

    if (this.syncChannel) {
      this.syncChannel.postMessage(payload);
    }

  }

  private generateSyncOrigin(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
