import '@angular/compiler';
import { ChangeDetectorRef } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { EstoqueService } from '../../services/estoque.service';
import { ModalService } from '../../services/modal.service';
import { EstoqueComponent } from './estoque.component';
import { ProdutoService } from '../../services/produto.service';

describe('EstoqueComponent', () => {
  function createComponent(confirmation = true) {
    const service = {
      totalKits$: new BehaviorSubject(10),
      historico$: new BehaviorSubject([]),
      loadEstoque: vi.fn(() => of({ totalKits: 10, historico: [] })),
      movimentar: vi.fn(() => of({ totalKits: 8, historico: [] }))
    };
    const modal = { confirm: vi.fn(() => Promise.resolve(confirmation)) };
    const cdr = { markForCheck: vi.fn() };
    const products = { produtos$: new BehaviorSubject([]), loadAll: vi.fn(() => of([])) };
    const component = new EstoqueComponent(service as unknown as EstoqueService,
      cdr as unknown as ChangeDetectorRef, modal as unknown as ModalService, products as unknown as ProdutoService);
    component.produtoId = 1;
    return { component, service, modal, cdr };
  }

  it('subscribes to inventory state and requests initial snapshot', () => {
    const { component, service } = createComponent();
    component.ngOnInit();
    expect(component.totalKits).toBe(10);
    expect(service.loadEstoque).toHaveBeenCalledOnce();
    component.ngOnDestroy();
  });

  it('rejects invalid movement without calling API', async () => {
    const { component, service } = createComponent();
    component.movement.quantidade = 0;
    await component.submitMovement({ resetForm: vi.fn() } as never);
    expect(component.movementError).toContain('campos obrigatórios');
    expect(service.movimentar).not.toHaveBeenCalled();
  });

  it('rejects an empty movement reason independently of quantity', async () => {
    const { component, service } = createComponent();
    component.movement.quantidade = 2;
    component.movement.motivo = '   ';
    await component.submitMovement({ resetForm: vi.fn() } as never);
    expect(component.movementError).toContain('campos obrigatórios');
    expect(service.movimentar).not.toHaveBeenCalled();
  });

  it('requires confirmation for outgoing movement and skips cancelled movement', async () => {
    const { component, service, modal } = createComponent(false);
    component.movement = { tipo: 'SAIDA', quantidade: 2, motivo: '  baixa  ' } as never;
    await component.submitMovement({ resetForm: vi.fn() } as never);
    expect(modal.confirm).toHaveBeenCalledOnce();
    expect(service.movimentar).not.toHaveBeenCalled();
  });

  it('trims movement reason, submits, and resets form on success', async () => {
    const { component, service } = createComponent(true);
    const resetForm = vi.fn();
    service.movimentar.mockReturnValueOnce(of({
      totalKits: 8,
      historico: [
        { id: 1, data: '2026-01-01T00:00:00' },
        { id: 2, data: '2026-02-01T00:00:00' }
      ]
    }));
    component.movement = { tipo: 'SAIDA', quantidade: 2, motivo: '  baixa  ' } as never;
    await component.submitMovement({ resetForm } as never);
    expect(service.movimentar).toHaveBeenCalledWith({ produtoId: 1, tipo: 'SAIDA', quantidade: 2, motivo: 'baixa' });
    expect(component.totalKits).toBe(8);
    expect(component.saving).toBe(false);
    expect(component.historico.map((item) => item.id)).toEqual([2, 1]);
    expect(resetForm).toHaveBeenCalledWith({ produtoId: null, tipo: 'ENTRADA', quantidade: 1, motivo: '' });
  });

  it('shows API errors and releases saving state', async () => {
    const { component, service } = createComponent();
    service.movimentar.mockReturnValue(throwError(() => new Error('Sem estoque')));
    component.movement = { tipo: 'ENTRADA', quantidade: 1, motivo: 'reposicao' } as never;
    await component.submitMovement({ resetForm: vi.fn() } as never);
    expect(component.movementError).toBe('Sem estoque');
    expect(component.saving).toBe(false);
  });

  it('sorts initial history by date, formats dates and ignores reentrant submit', async () => {
    const { component, service } = createComponent();
    service.historico$.next([
      { id: 1, data: '2026-01-01T00:00:00' },
      { id: 2, data: '2026-02-01T00:00:00' }
    ] as never);
    component.ngOnInit();
    expect(component.historico.map((item) => item.id)).toEqual([2, 1]);
    expect(component.formatDate()).toBe('-');
    expect(component.formatDate('2026-09-23T12:30:00')).toContain('23/09/2026');
    component.saving = true;
    await component.submitMovement({ resetForm: vi.fn() } as never);
    expect(service.movimentar).not.toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('sets movement type without submitting', () => {
    const { component, service } = createComponent();
    component.setMovementType('SAIDA');
    expect(component.movement.tipo).toBe('SAIDA');
    expect(service.movimentar).not.toHaveBeenCalled();
  });
});
