import '@angular/compiler';
import { HttpClient } from '@angular/common/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { ProdutoService } from './produto.service';

describe('ProdutoService', () => {
  let service: ProdutoService;
  let get: ReturnType<typeof vi.fn>;
  let post: ReturnType<typeof vi.fn>;
  let put: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    get = vi.fn(() => of([]));
    post = vi.fn((url: string) => url.endsWith('/ajustar-estoque')
      ? of({ id: 1, nome: 'new', estoqueAtual: 5, estoqueMinimo: 1 })
      : of({ id: 2, nome: 'Kit B', estoqueAtual: 0, estoqueMinimo: 2 }));
    put = vi.fn(() => of({ id: 1, nome: 'new', estoqueAtual: 1, estoqueMinimo: 1 }));
    service = new ProdutoService({ get, post, put } as unknown as HttpClient);
  });

  it('loads products and updates the observable collection', () => {
    const products = [{ id: 1, nome: 'Kit A', estoqueAtual: 3, estoqueMinimo: 2 }];
    get.mockReturnValueOnce(of(products));
    service.loadAll().subscribe();
    expect(get).toHaveBeenCalledWith('/api/produtos');
    expect(service.produtos$.value).toEqual(products);
  });

  it('appends created product to current collection', () => {
    service.produtos$.next([{ id: 1, nome: 'Kit A', estoqueAtual: 3, estoqueMinimo: 2 }]);
    const payload = { nome: 'Kit B', codigoProduto: '02', codigoSerie: 'S1' };
    service.create(payload).subscribe();
    expect(post).toHaveBeenCalledWith('/api/produtos', payload);
    expect(service.produtos$.value.map((item) => item.id)).toEqual([1, 2]);
  });

  it('replaces updated product and posts stock adjustments with delta', () => {
    service.produtos$.next([{ id: 1, nome: 'old', estoqueAtual: 1, estoqueMinimo: 1 }]);
    service.update(1, { nome: 'new' }).subscribe();
    expect(put).toHaveBeenCalledWith('/api/produtos/1', { nome: 'new' });
    expect(service.produtos$.value[0].nome).toBe('new');

    service.ajustarEstoque(1, 4).subscribe();
    expect(post).toHaveBeenCalledWith('/api/produtos/1/ajustar-estoque', { delta: 4 });
    expect(service.produtos$.value[0].estoqueAtual).toBe(5);
  });

  it('propagates API failures and leaves cached products unchanged', () => {
    const failure = new Error('API indisponível');
    const cached = [{ id: 1, nome: 'Kit', estoqueAtual: 3, estoqueMinimo: 2 }];
    service.produtos$.next(cached);
    get.mockReturnValueOnce(throwError(() => failure));
    let loadError: unknown;
    service.loadAll().subscribe({ error: (error) => loadError = error });
    expect(loadError).toBe(failure);
    expect(service.produtos$.value).toEqual(cached);

    post.mockReturnValueOnce(throwError(() => failure));
    let createError: unknown;
    service.create({ nome: 'Erro', codigoProduto: '1', codigoSerie: 'A' }).subscribe({ error: (error) => createError = error });
    expect(createError).toBe(failure);
    expect(service.produtos$.value).toEqual(cached);
  });

  it('propagates failures from update and stock adjustment requests', () => {
    const failure = new Error('Falha de gravação');
    put.mockReturnValueOnce(throwError(() => failure));
    let updateError: unknown;
    service.update(1, { nome: 'alterado' }).subscribe({ error: (error) => updateError = error });
    expect(updateError).toBe(failure);

    post.mockReturnValueOnce(throwError(() => failure));
    let adjustError: unknown;
    service.ajustarEstoque(1, -1).subscribe({ error: (error) => adjustError = error });
    expect(adjustError).toBe(failure);
  });

  it('refreshes product stock periodically and stops when destroyed', () => {
    vi.useFakeTimers();
    const fetch = vi.fn(() => of([{ id: 1, nome: 'Kit', estoqueAtual: 4 }]));
    const periodic = new ProdutoService({ get: fetch } as unknown as HttpClient);
    vi.advanceTimersByTime(15000);
    expect(periodic.produtos$.value[0].estoqueAtual).toBe(4);
    periodic.ngOnDestroy();
    vi.advanceTimersByTime(15000);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
