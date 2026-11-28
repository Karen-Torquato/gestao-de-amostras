import { HttpClient } from '@angular/common/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { EstoqueSnapshot } from '../models/estoque';
import { EstoqueService } from './estoque.service';

class TestBroadcastChannel {
  static instance: TestBroadcastChannel;
  onmessage?: (event: MessageEvent) => void;
  postMessage = vi.fn();
  constructor(readonly name: string) { TestBroadcastChannel.instance = this; }
}

describe('EstoqueService', () => {
  let service: EstoqueService;
  let get: ReturnType<typeof vi.fn>;
  let post: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('BroadcastChannel', TestBroadcastChannel);
    get = vi.fn(() => of({ totalKits: 0, historico: [] } satisfies EstoqueSnapshot));
    post = vi.fn(() => of({ totalKits: 0, historico: [] } satisfies EstoqueSnapshot));
    service = new EstoqueService({ get, post } as unknown as HttpClient);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('loads inventory and publishes total and history', () => {
    const snapshot = { totalKits: 12, historico: [{ id: 1, tipo: 'ENTRADA', quantidade: 12 }] } as EstoqueSnapshot;
    get.mockReturnValueOnce(of(snapshot));
    service.loadEstoque().subscribe();
    expect(get).toHaveBeenCalledWith('/api/estoque');
    expect(service.totalKits$.value).toBe(12);
    expect(service.historico$.value).toEqual(snapshot.historico);
  });

  it('submits stock movement and publishes returned state', () => {
    const snapshot = { totalKits: 8, historico: [] } as EstoqueSnapshot;
    post.mockReturnValueOnce(of(snapshot));
    const payload = { produtoId: 1, tipo: 'SAIDA' as const, quantidade: 2, motivo: 'Paciente' };
    service.movimentar(payload).subscribe();
    expect(post).toHaveBeenCalledWith('/api/estoque/movimentar', payload);
    expect(service.totalKits$.value).toBe(8);
  });

  it('refreshes inventory after a patient workflow change', () => {
    get.mockReturnValueOnce(of({ totalKits: 4, historico: [] }));
    service.refreshAfterPatientChange().subscribe();
    expect(service.totalKits$.value).toBe(4);
  });

  it('auto-refreshes periodically and ignores transient background errors', () => {
    const next = { totalKits: 6, historico: [] } as EstoqueSnapshot;
    get.mockClear();
    get.mockReturnValueOnce(of(next));
    vi.advanceTimersByTime(15000);
    expect(service.totalKits$.value).toBe(6);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('syncs across tabs only for messages from another origin', () => {
    get.mockClear();
    get.mockReturnValue(of({ totalKits: 7, historico: [] }));
    service.movimentar({ produtoId: 1, tipo: 'ENTRADA', quantidade: 1, motivo: 'teste' }).subscribe();
    const localMessage = TestBroadcastChannel.instance.postMessage.mock.calls[0][0];
    const initialCalls = get.mock.calls.length;
    TestBroadcastChannel.instance.onmessage?.({ data: localMessage } as MessageEvent);
    expect(get).toHaveBeenCalledTimes(initialCalls);
    TestBroadcastChannel.instance.onmessage?.({ data: { origin: 'remote', timestamp: 1, reason: 'movimentacao' } } as MessageEvent);
    expect(get).toHaveBeenCalledTimes(initialCalls + 1);
    expect(service.totalKits$.value).toBe(7);
    expect(TestBroadcastChannel.instance.postMessage).toHaveBeenCalledWith(expect.objectContaining({ reason: 'movimentacao' }));
  });

  it('propagates foreground API failures and suppresses background polling failures', () => {
    const failure = new Error('offline');
    get.mockReturnValueOnce(throwError(() => failure));
    let readError: unknown;
    service.loadEstoque().subscribe({ error: (error) => readError = error });
    expect(readError).toBe(failure);

    post.mockReturnValueOnce(throwError(() => failure));
    let movementError: unknown;
    service.movimentar({ produtoId: 1, tipo: 'ENTRADA', quantidade: 1, motivo: 'x' }).subscribe({ error: (error) => movementError = error });
    expect(movementError).toBe(failure);

    get.mockReturnValueOnce(throwError(() => failure));
    let refreshError: unknown;
    service.refreshAfterPatientChange().subscribe({ error: (error) => refreshError = error });
    expect(refreshError).toBe(failure);

    get.mockReturnValue(throwError(() => failure));
    expect(() => vi.advanceTimersByTime(15000)).not.toThrow();
  });

  it('supports environments without BroadcastChannel and ignores failed remote refreshes', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const local = new EstoqueService({ get, post } as unknown as HttpClient);
    post.mockReturnValueOnce(of({ totalKits: 2, historico: [] }));
    expect(() => local.movimentar({ produtoId: 1, tipo: 'ENTRADA', quantidade: 1, motivo: 'x' }).subscribe()).not.toThrow();

    class ChannelMock {
      static instance: ChannelMock;
      onmessage?: (event: MessageEvent) => void;
      postMessage = vi.fn();
      constructor() { ChannelMock.instance = this; }
    }
    vi.stubGlobal('BroadcastChannel', ChannelMock);
    get.mockReturnValue(of({ totalKits: 1, historico: [] }));
    const channelService = new EstoqueService({ get, post } as unknown as HttpClient);
    get.mockReturnValueOnce(throwError(() => new Error('remote failed')));
    ChannelMock.instance.onmessage?.({ data: { origin: 'remote', timestamp: 1, reason: 'paciente' } } as MessageEvent);
    expect(channelService.totalKits$.value).toBe(1);
  });

  it('does not start browser-only sync or polling when window is unavailable', () => {
    vi.stubGlobal('window', undefined);
    get.mockClear();
    const serverService = new EstoqueService({ get, post } as unknown as HttpClient);
    serverService.movimentar({ produtoId: 1, tipo: 'ENTRADA', quantidade: 1, motivo: 'ssr' }).subscribe();
    expect(get).not.toHaveBeenCalled();
    expect(TestBroadcastChannel.instance.postMessage).not.toHaveBeenCalled();
  });
});
