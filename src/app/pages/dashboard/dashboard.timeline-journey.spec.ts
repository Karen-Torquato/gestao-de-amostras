import '@angular/compiler';
import { ChangeDetectorRef, DestroyRef } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of } from 'rxjs';
import { NovoPacienteService } from '../../services/novo-paciente.service';
import { ProdutoService } from '../../services/produto.service';
import { NovoPaciente } from '../../models/novo-paciente';
import { Produto } from '../../models/produto';
import { DashboardComponent } from './dashboard.component';

describe('Dashboard timeline journey (critical flow)', () => {
  function createComponent() {
    const records$ = new BehaviorSubject<NovoPaciente[]>([]);
    const products$ = new BehaviorSubject<Produto[]>([]);
    const patientService = {
      registros$: records$,
      loadAll: vi.fn(() => of([])),
      update: vi.fn((id: number) => of({ id, nome: 'Paciente jornada' } as NovoPaciente))
    };
    const productService = { produtos$: products$, loadAll: vi.fn(() => of([])) };
    const cdr = { markForCheck: vi.fn() };
    const destroyRef = { destroyed: false, onDestroy: () => () => undefined } as DestroyRef;
    const component = new DashboardComponent(
      patientService as unknown as NovoPacienteService,
      productService as unknown as ProdutoService,
      cdr as unknown as ChangeDetectorRef,
      destroyRef
    );
    return { component, patientService };
  }

  it('advances through every timeline stage using markAsCompleted with partial backend responses', () => {
    const { component, patientService } = createComponent();
    component.openDrawer({ id: 701, nome: 'Paciente jornada', statusResultado: 'Pendente' });
    component.drawerModel.codigoRastreio = 'TRACK-001';
    expect(component.drawerTimeline.find((item) => item.state === 'current')?.key).toBe('stock-left');

    const expectedCurrent = [
      'delivered',
      'collection-in-progress',
      'collection-done',
      'in-hand-br',
      'sent-luminara',
      'result-ready'
    ] as const;

    for (const nextStage of expectedCurrent) {
      component.drawerCompleteDate = '2026-10-01T11:00';
      component.markAsCompleted();
      expect(component.drawerTimeline.find((item) => item.state === 'current')?.key).toBe(nextStage);
    }

    component.drawerCompleteDate = '2026-10-01T11:01';
    component.markAsCompleted();

    expect(component.drawerTimeline.every((item) => item.state === 'completed')).toBe(true);
    expect(component.drawerActionMessage).toBe('Etapa 7 marcada como concluída.');
    expect(patientService.update).toHaveBeenCalledTimes(7);
  });
});
