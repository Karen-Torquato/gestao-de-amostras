import '@angular/compiler';
import { ChangeDetectorRef, DestroyRef } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { ProdutoService } from '../../services/produto.service';
import { ProdutosComponent } from './produtos.component';

describe('ProdutosComponent', () => {
  function createComponent() {
    const produtos$ = new BehaviorSubject([{ id: 1, nome: 'Kit', codigoProduto: '01', codigoSerie: 'A', estoqueAtual: 2, estoqueMinimo: 1 }]);
    const create = vi.fn(() => of({}));
    const ajustarEstoque = vi.fn(() => of({}));
    const listarAuditoria = vi.fn(() => of([]));
    const service = { produtos$, loadAll: vi.fn(() => of([])), create, update: vi.fn(() => of({})), ajustarEstoque, listarAuditoria };
    const cdr = { markForCheck: vi.fn() };
    const destroyRef = { destroyed: false, onDestroy: () => () => undefined } as DestroyRef;
    const component = new ProdutosComponent(service as unknown as ProdutoService, cdr as unknown as ChangeDetectorRef, destroyRef);
    return { component, service, cdr };
  }

  it('allows product management in the demo', () => {
    expect(createComponent().component.canManageProducts).toBe(true);
  });

  it('validates required product fields and submits a valid product', () => {
    const { component, service } = createComponent();
    component.submit();
    expect(component.errorMessage).toContain('Preencha nome');
    expect(service.create).not.toHaveBeenCalled();

    component.model = { nome: 'Produto', codigoProduto: '03', codigoSerie: 'B', estoqueAtual: 1, estoqueMinimo: 2 };
    const payload = component.model;
    component.submit();
    expect(service.create).toHaveBeenCalledWith(payload);
    expect(component.successMessage).toBe('Produto cadastrado com sucesso.');
    expect(component.saving).toBe(false);
    expect(component.model).toEqual({ nome: '', codigoProduto: '', codigoSerie: '', estoqueAtual: 0, estoqueMinimo: 5 });
  });

  it.each([
    [{ nome: '', codigoProduto: '01', codigoSerie: 'A' }, 'nome'],
    [{ nome: 'Kit', codigoProduto: '', codigoSerie: 'A' }, 'código do produto'],
    [{ nome: 'Kit', codigoProduto: '01', codigoSerie: '' }, 'código de série']
  ])('validates each required product field independently %#', (model, expectedMessage) => {
    const { component, service } = createComponent();
    component.model = model as never;
    component.submit();
    expect(component.errorMessage).toContain(expectedMessage as string);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('does not adjust stock for missing product IDs', () => {
    const admin = createComponent();
    admin.component.ajustarEstoque({ nome: 'Sem ID' } as never, 1);
    expect(admin.service.ajustarEstoque).not.toHaveBeenCalled();
  });

  it('surfaces API failure and resets saving state', () => {
    const { component, service } = createComponent();
    service.create.mockReturnValue(throwError(() => new Error('Falha')));
    component.model = { nome: 'Produto', codigoProduto: '03', codigoSerie: 'B', estoqueAtual: 0, estoqueMinimo: 5 };
    component.submit();
    expect(component.saving).toBe(false);
    expect(component.errorMessage).toBe('Falha');
  });

  it('shows create and stock-adjustment errors from API', () => {
    const { component, service } = createComponent();
    service.create.mockReturnValue(throwError(() => new Error('Conflito de código')));
    component.model = { nome: 'Produto', codigoProduto: '03', codigoSerie: 'B', estoqueAtual: 0, estoqueMinimo: 5 };
    component.submit();
    expect(component.errorMessage).toBe('Conflito de código');
    expect(component.saving).toBe(false);

    service.ajustarEstoque.mockReturnValue(throwError(() => new Error('Sem estoque')));
    component.ajustarEstoque({ id: 1, nome: 'Kit' } as never, -9);
    expect(component.errorMessage).toBe('Sem estoque');
  });

  it('loads products into the component and refreshes view', () => {
    const { component, service, cdr } = createComponent();
    component.ngOnInit();
    expect(service.loadAll).toHaveBeenCalledOnce();
    expect(component.produtos).toEqual(service.produtos$.value);
    expect(cdr.markForCheck).toHaveBeenCalled();
  });

  it('edits an existing product and validates stock values', () => {
    const { component, service } = createComponent();
    component.editProduto(service.produtos$.value[0]);
    component.model.estoqueMinimo = -1;
    component.submit();
    expect(service.update).not.toHaveBeenCalled();
    component.model.estoqueMinimo = 2;
    component.submit();
    expect(service.update).toHaveBeenCalledWith(1, expect.objectContaining({ estoqueMinimo: 2 }));
    expect(component.successMessage).toBe('Produto atualizado com sucesso.');
  });

  it('opens and closes products modal only when there are items', () => {
    const { component } = createComponent();
    component.produtos = [];
    component.openProdutosModal();
    expect(component.produtosModalVisible).toBe(false);

    component.produtos = [{ id: 9, nome: 'Kit X' } as never];
    component.openProdutosModal();
    expect(component.produtosModalVisible).toBe(true);
    component.closeProdutosModal();
    expect(component.produtosModalVisible).toBe(false);
  });

  it('loads and toggles product audit on demand', () => {
    const { component, service } = createComponent();
    const produto = { id: 1, nome: 'Kit' } as never;
    service.listarAuditoria.mockReturnValueOnce(of([{ id: 11, tipo: 'ENTRADA', quantidade: 2 }]));

    component.toggleAuditoria(produto);
    expect(service.listarAuditoria).toHaveBeenCalledWith(1);
    expect(component.isAuditoriaAberta(produto)).toBe(true);
    expect(component.getAuditoria(produto).length).toBe(1);

    component.toggleAuditoria(produto);
    expect(component.isAuditoriaAberta(produto)).toBe(false);
  });

  it('refreshes opened audit after stock adjustment', () => {
    const { component, service } = createComponent();
    const produto = { id: 1, nome: 'Kit' } as never;
    service.listarAuditoria
      .mockReturnValueOnce(of([{ id: 11, tipo: 'ENTRADA', quantidade: 2 }]))
      .mockReturnValueOnce(of([{ id: 12, tipo: 'SAIDA', quantidade: 1 }]));

    component.toggleAuditoria(produto);
    expect(component.getAuditoria(produto)[0]?.id).toBe(11);

    component.ajustarEstoque(produto, -1);

    expect(service.listarAuditoria).toHaveBeenCalledTimes(2);
    expect(component.getAuditoria(produto)[0]?.id).toBe(12);
  });
});
