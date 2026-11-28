import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, EMPTY, catchError, interval, startWith, switchMap, tap, throwError } from 'rxjs';
import { EstoqueSnapshot, MovimentoEstoque } from '../models/estoque';

interface EstoqueSyncEvent {
  origin: string;
  timestamp: number;
  reason: 'movimentacao' | 'paciente';
}

@Injectable({ providedIn: 'root' })
export class EstoqueService {
  readonly totalKits$ = new BehaviorSubject<number>(0);
  readonly historico$ = new BehaviorSubject<MovimentoEstoque[]>([]);
  private readonly autoRefreshMs = 15000;
  private readonly syncChannelName = 'amostras-estoque-sync';
  private readonly syncOrigin = this.generateSyncOrigin();
  private readonly syncChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(this.syncChannelName) : undefined;

  constructor(private readonly http: HttpClient) {
    this.setupCrossTabSync();
    this.setupAutoRefresh();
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

  movimentar(payload: { tipo: 'ENTRADA' | 'SAIDA'; quantidade: number; motivo: string }) {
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

    interval(this.autoRefreshMs)
      .pipe(
        startWith(0),
        switchMap(() => this.http.get<EstoqueSnapshot>('/api/estoque').pipe(catchError(() => EMPTY)))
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
        error: () => {
          // Keep current stock snapshot if a background sync request fails.
        }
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
