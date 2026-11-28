import { HttpClient } from '@angular/common/http';
import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, EMPTY, Subscription, catchError, interval, map, startWith, switchMap, tap, throwError } from 'rxjs';
import { NovoPaciente, NovoPacienteInput } from '../models/novo-paciente';

interface PacientePage {
  content?: NovoPaciente[];
}

interface PacienteSyncEvent {
  origin: string;
  timestamp: number;
  reason: 'create' | 'update';
}

type PacientePayload = NovoPaciente & {
  createdAt?: string | unknown;
  updatedAt?: string | unknown;
  criado_em?: string | unknown;
  atualizado_em?: string | unknown;
};

@Injectable({ providedIn: 'root' })
export class NovoPacienteService implements OnDestroy {
  readonly registros$ = new BehaviorSubject<NovoPaciente[]>([]);
  private readonly autoRefreshMs = 15000;
  private readonly syncChannelName = 'amostras-pacientes-sync';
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

  loadAll() {
    return this.http.get<NovoPaciente[] | PacientePage>('/api/pacientes?page=0&size=100&sort=criadoEm&direction=desc').pipe(
      map((response) => this.extractItems(response)),
      tap((items) => this.registros$.next((items ?? []).map((item) => this.normalizePaciente(item)))),
      catchError((error) => throwError(() => error))
    );
  }

  getById(id: number) {
    return this.http
      .get<NovoPaciente>(`/api/pacientes/${id}`)
      .pipe(
        map((item) => this.normalizePaciente(item)),
        catchError((error) => throwError(() => error))
      );
  }

  create(payload: NovoPacienteInput) {
    return this.http.post<NovoPaciente>('/api/pacientes', payload).pipe(
      map((novo) => this.normalizePaciente(novo)),
      tap((novo) => {
        this.registros$.next([...this.registros$.value.filter((item) => item.id !== novo.id), novo]);
        this.broadcastSync('create');
      }),
      catchError((error) => throwError(() => error))
    );
  }

  update(id: number, payload: Partial<NovoPacienteInput>) {
    return this.http.put<NovoPaciente>(`/api/pacientes/${id}`, payload).pipe(
      map((updated) => this.normalizePaciente(updated)),
      tap((updated) => {
        const current = this.registros$.value;
        this.registros$.next(current.map((item) => (item.id === updated.id ? updated : item)));
        this.broadcastSync('update');
      }),
      catchError((error) => throwError(() => error))
    );
  }

  private setupCrossTabSync() {
    if (typeof window === 'undefined') {
      return;
    }

    if (this.syncChannel) {
      this.syncChannel.onmessage = (event: MessageEvent<PacienteSyncEvent>) => {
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
        switchMap(() => this.http
          .get<NovoPaciente[] | PacientePage>('/api/pacientes?page=0&size=100&sort=criadoEm&direction=desc')
          .pipe(map((response) => this.extractItems(response).map((item) => this.normalizePaciente(item))), catchError(() => {
            console.warn('Não foi possível atualizar os pacientes em segundo plano.');
            return EMPTY;
          })))
      )
      .subscribe((items) => this.registros$.next(items ?? []));
  }

  private refreshFromRemoteSync() {
    this.http
      .get<NovoPaciente[] | PacientePage>('/api/pacientes?page=0&size=100&sort=criadoEm&direction=desc')
      .pipe(map((response) => this.extractItems(response)), catchError((error) => throwError(() => error)))
      .subscribe({
        next: (items) => this.registros$.next((items ?? []).map((item) => this.normalizePaciente(item))),
        error: () => console.warn('Não foi possível sincronizar os pacientes entre abas.')
      });
  }

  private broadcastSync(reason: PacienteSyncEvent['reason']) {
    if (typeof window === 'undefined') {
      return;
    }

    const payload: PacienteSyncEvent = {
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

  private extractItems(response: NovoPaciente[] | PacientePage): NovoPaciente[] {
    return Array.isArray(response) ? response : response.content ?? [];
  }

  private normalizePaciente(item: NovoPaciente): NovoPaciente {
    const raw = item as PacientePayload;
    const criadoEm = this.normalizeDateValue(raw.criadoEm)
      ?? this.normalizeDateValue(raw.createdAt)
      ?? this.normalizeDateValue(raw.criado_em);
    const atualizadoEm = this.normalizeDateValue(raw.atualizadoEm)
      ?? this.normalizeDateValue(raw.updatedAt)
      ?? this.normalizeDateValue(raw.atualizado_em)
      ?? criadoEm;

    return {
      ...item,
      criadoEm: criadoEm ?? undefined,
      atualizadoEm: atualizadoEm ?? undefined
    };
  }

  private normalizeDateValue(value: unknown): string | null {
    if (value == null) {
      return null;
    }

    if (Array.isArray(value)) {
      if (value.length < 3) {
        return null;
      }
      const [year, month, day, hour = 0, minute = 0, second = 0] = value.map((entry) => Number(entry));
      if ([year, month, day, hour, minute, second].some((entry) => Number.isNaN(entry))) {
        return null;
      }
      const parsed = new Date(year, month - 1, day, hour, minute, second);
      return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
    }

    if (typeof value === 'number') {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) {
        return null;
      }
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) {
        return trimmed;
      }
      const normalized = trimmed.replace(' ', 'T');
      const normalizedDate = new Date(normalized);
      return Number.isNaN(normalizedDate.getTime()) ? null : normalized;
    }

    return null;
  }
}
