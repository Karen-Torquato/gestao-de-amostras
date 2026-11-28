import { HttpClient } from '@angular/common/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { NovoPaciente } from '../models/novo-paciente';
import { NovoPacienteService } from './novo-paciente.service';

class TestBroadcastChannel {
  static instance: TestBroadcastChannel;
  onmessage?: (event: MessageEvent) => void;
  postMessage = vi.fn();
  constructor(readonly name: string) { TestBroadcastChannel.instance = this; }
}

describe('NovoPacienteService', () => {
  let service: NovoPacienteService;
  let get: ReturnType<typeof vi.fn>;
  let post: ReturnType<typeof vi.fn>;
  let put: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('BroadcastChannel', TestBroadcastChannel);
    get = vi.fn(() => of([]));
    post = vi.fn(() => of({ id: 3, nome: 'Novo' } satisfies NovoPaciente));
    put = vi.fn(() => of({ id: 3, nome: 'Atualizado' } satisfies NovoPaciente));
    service = new NovoPacienteService({ get, post, put } as unknown as HttpClient);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('loads either an array or a paginated response', () => {
    const records = [{ id: 1, nome: 'Ana' } satisfies NovoPaciente];
    get.mockReturnValueOnce(of({ content: records }));
    service.loadAll().subscribe();
    expect(get).toHaveBeenCalledWith('/api/pacientes?page=0&size=100&sort=criadoEm&direction=desc');
    expect(service.registros$.value).toEqual(records);
  });

  it('normalizes created and updated date aliases from API payloads', () => {
    get.mockReturnValueOnce(of({
      content: [{
        id: 7,
        nome: 'Paciente',
        createdAt: '2026-10-01T12:00:00',
        atualizado_em: [2026, 10, 1, 12, 30, 0]
      }]
    }));

    service.loadAll().subscribe();
    expect(service.registros$.value[0].criadoEm).toBe('2026-10-01T12:00:00');
    expect(service.registros$.value[0].atualizadoEm).toBeTruthy();
  });

  it('creates and updates patient records in the observable state', () => {
    service.create({ nome: 'Novo' }).subscribe();
    expect(post).toHaveBeenCalledWith('/api/pacientes', { nome: 'Novo' });
    expect(service.registros$.value).toEqual([{ id: 3, nome: 'Novo' }]);

    put.mockReturnValueOnce(of({ id: 3, nome: 'Atualizado' }));
    service.update(3, { nome: 'Atualizado' }).subscribe();
    expect(put).toHaveBeenCalledWith('/api/pacientes/3', { nome: 'Atualizado' });
    expect(service.registros$.value).toEqual([{ id: 3, nome: 'Atualizado' }]);
  });

  it('loads a patient by ID', () => {
    get.mockReturnValueOnce(of({ id: 9, nome: 'Paciente' }));
    let received: NovoPaciente | undefined;
    service.getById(9).subscribe((patient) => received = patient);
    expect(get).toHaveBeenCalledWith('/api/pacientes/9');
    expect(received?.nome).toBe('Paciente');
  });

  it('auto-refreshes the patient page at the configured interval', () => {
    get.mockClear();
    get.mockReturnValueOnce(of([{ id: 8, nome: 'Atualizado' }]));
    vi.advanceTimersByTime(15000);
    expect(get).toHaveBeenCalledTimes(1);
    expect(service.registros$.value[0].nome).toBe('Atualizado');
  });

  it('refreshes other tabs over BroadcastChannel and broadcasts local changes', () => {
    get.mockClear();
    get.mockReturnValue(of([{ id: 9, nome: 'Remote' }]));
    service.create({ nome: 'Local' }).subscribe();
    const localMessage = TestBroadcastChannel.instance.postMessage.mock.calls[0][0];
    const initialCalls = get.mock.calls.length;
    TestBroadcastChannel.instance.onmessage?.({ data: localMessage } as MessageEvent);
    expect(get).toHaveBeenCalledTimes(initialCalls);
    TestBroadcastChannel.instance.onmessage?.({ data: { origin: 'other-tab', timestamp: 1, reason: 'update' } } as MessageEvent);
    expect(get).toHaveBeenCalledTimes(initialCalls + 1);
    expect(service.registros$.value[0].nome).toBe('Remote');
    expect(TestBroadcastChannel.instance.postMessage).toHaveBeenCalledWith(expect.objectContaining({ reason: 'create' }));
  });

  it('propagates foreground API errors but keeps background auto-refresh resilient', () => {
    const failure = new Error('offline');
    get.mockReturnValueOnce(throwError(() => failure));
    let loadError: unknown;
    service.loadAll().subscribe({ error: (error) => loadError = error });
    expect(loadError).toBe(failure);

    get.mockReturnValueOnce(throwError(() => failure));
    let byIdError: unknown;
    service.getById(4).subscribe({ error: (error) => byIdError = error });
    expect(byIdError).toBe(failure);

    post.mockReturnValueOnce(throwError(() => failure));
    let createError: unknown;
    service.create({ nome: 'Paciente' }).subscribe({ error: (error) => createError = error });
    expect(createError).toBe(failure);

    put.mockReturnValueOnce(throwError(() => failure));
    let updateError: unknown;
    service.update(4, { nome: 'Paciente' }).subscribe({ error: (error) => updateError = error });
    expect(updateError).toBe(failure);

    get.mockReturnValue(throwError(() => failure));
    expect(() => vi.advanceTimersByTime(15000)).not.toThrow();
  });

  it('supports no BroadcastChannel and ignores errors from cross-tab refresh', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const noChannelService = new NovoPacienteService({ get, post, put } as unknown as HttpClient);
    expect(() => noChannelService.create({ nome: 'Sem canal' }).subscribe()).not.toThrow();

    class ChannelMock {
      static instance: ChannelMock;
      onmessage?: (event: MessageEvent) => void;
      postMessage = vi.fn();
      constructor() { ChannelMock.instance = this; }
    }
    vi.stubGlobal('BroadcastChannel', ChannelMock);
    get.mockReturnValueOnce(throwError(() => new Error('remote failed')));
    const channelService = new NovoPacienteService({ get, post, put } as unknown as HttpClient);
    ChannelMock.instance.onmessage?.({ data: { origin: 'remote', timestamp: 1, reason: 'update' } } as MessageEvent);
    expect(channelService.registros$.value).toEqual([]);
  });

  it('does not start browser-only sync or polling when window is unavailable', () => {
    vi.stubGlobal('window', undefined);
    get.mockClear();
    const serverService = new NovoPacienteService({ get, post, put } as unknown as HttpClient);
    serverService.create({ nome: 'SSR' }).subscribe();
    expect(get).not.toHaveBeenCalled();
    expect(TestBroadcastChannel.instance.postMessage).not.toHaveBeenCalled();
  });
});
