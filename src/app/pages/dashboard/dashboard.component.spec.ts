import '@angular/compiler';
import { ChangeDetectorRef, DestroyRef } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { NovoPacienteService } from '../../services/novo-paciente.service';
import { ProdutoService } from '../../services/produto.service';
import { NovoPaciente } from '../../models/novo-paciente';
import { Produto } from '../../models/produto';
import { DashboardComponent } from './dashboard.component';

describe('DashboardComponent', () => {
  function createComponent() {
    const records$ = new BehaviorSubject<NovoPaciente[]>([]);
    const products$ = new BehaviorSubject<Produto[]>([]);
    const patientService = {
      registros$: records$,
      loadAll: vi.fn(() => of([])),
      update: vi.fn((id: number, patch: Partial<NovoPaciente>) => of({ id, nome: 'Atualizado', ...patch } as NovoPaciente))
    };
    const productService = { produtos$: products$, loadAll: vi.fn(() => of([])) };
    const cdr = { markForCheck: vi.fn() };
    const destroyCallbacks: Array<() => void> = [];
    const destroyRef = {
      destroyed: false,
      onDestroy: (callback: () => void) => {
        destroyCallbacks.push(callback);
        return () => undefined;
      }
    } as DestroyRef;
    const component = new DashboardComponent(
      patientService as unknown as NovoPacienteService,
      productService as unknown as ProdutoService,
      cdr as unknown as ChangeDetectorRef,
      destroyRef
    );
    return { component, records$, products$, patientService, productService, cdr, destroy: () => destroyCallbacks.forEach((callback) => callback()) };
  }

  it('stops reacting to service streams after destruction', () => {
    const { component, records$, cdr, destroy } = createComponent();
    component.ngOnInit();
    destroy();
    const updatesAfterDestroy = cdr.markForCheck.mock.calls.length;

    records$.next([{ id: 8, nome: 'Paciente posterior' }]);

    expect(component.patients).toEqual([]);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(updatesAfterDestroy);
  });

  it('loads product and patient streams and computes stock indicators', () => {
    const { component, records$, products$, patientService, productService } = createComponent();
    component.ngOnInit();
    products$.next([
      { id: 1, nome: 'A', estoqueAtual: 4, estoqueMinimo: 5 },
      { id: 2, nome: 'B', estoqueAtual: 8, estoqueMinimo: 5 }
    ]);
    records$.next([{ id: 5, nome: 'Paciente', statusResultado: 'Rascunho' }]);

    expect(component.totalKits).toBe(12);
    expect(component.lowStockProducts.map((product) => product.nome)).toEqual(['A']);
    expect(component.patients).toHaveLength(1);
    expect(patientService.loadAll).toHaveBeenCalledOnce();
    expect(productService.loadAll).toHaveBeenCalledOnce();
  });

  it('refreshes an open drawer when its selected patient changes in the service stream', () => {
    const { component, records$ } = createComponent();
    component.selectedPatient = { id: 5, nome: 'Old', statusResultado: 'Pendente' };
    component.ngOnInit();
    records$.next([{ id: 5, nome: 'Updated', statusResultado: 'Pendente' }, { id: 6, nome: 'Other' }]);
    expect(component.selectedPatient?.nome).toBe('Updated');
    expect(component.drawerModel.nome).toBe('Updated');
    component.drawerEditMode = true;
    component.drawerModel.nome = 'Editing locally';
    records$.next([{ id: 5, nome: 'Server update', statusResultado: 'Pendente' }]);
    expect(component.selectedPatient?.nome).toBe('Server update');
    expect(component.drawerModel.nome).toBe('Editing locally');
  });

  it('counts workflow cards excluding drafts and marks overdue stage', () => {
    const { component, patientService } = createComponent();
    component.totalKits = 20;
    component.patients = [
      { id: 1, nome: 'Pendente', statusResultado: 'Pendente' },
      { id: 2, nome: 'Draft', statusResultado: 'Rascunho' },
      { id: 3, nome: 'Atrasado', dataSaidaEstoque: '2026-09-02', statusResultado: 'Pendente', atrasado: true }
    ];
    const cards = component.workflowCards;
    expect(cards.find((card) => card.key === 'stock')?.value).toBe(20);
    expect(cards.find((card) => card.key === 'stock-left')?.value).toBe(1);
    expect(cards.find((card) => card.key === 'delivered')?.tone).toBe('danger');
    expect(component.isLowStock({ estoqueAtual: 4 } as Produto)).toBe(true);
    expect(component.isLowStock({ estoqueAtual: 5, estoqueMinimo: 5 } as Produto)).toBe(true);
  });

  it('counts every workflow stage and assigns overdue tones by stage', () => {
    const { component } = createComponent();
    component.patients = [
      { id: 1, nome: '1', statusResultado: 'Pendente', atrasado: true },
      { id: 2, nome: '2', dataSaidaEstoque: '1', statusResultado: 'Pendente', atrasado: true },
      { id: 3, nome: '3', dataSaidaEstoque: '1', dataEntrega: '2', statusResultado: 'Coleta em processo', atrasado: true },
      { id: 4, nome: '4', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', statusResultado: 'Coleta realizada', atrasado: true },
      { id: 5, nome: '5', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', atrasado: true },
      { id: 6, nome: '6', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '5', atrasado: true },
      { id: 7, nome: '7', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '5', dataEnviadoLuminara: '6', atrasado: true }
    ];
    const cards = component.workflowCards;
    expect(cards.filter((card) => card.filterKey).map((card) => card.value)).toEqual([1, 1, 0, 1, 2, 1, 1]);
    const timelineCards = cards.filter((card) => card.filterKey);
    expect(timelineCards.find((card) => card.key === 'collection-in-progress')?.tone).toBe('warning');
    expect(
      timelineCards
        .filter((card) => card.key !== 'collection-in-progress' && card.key !== 'result-ready')
        .every((card) => card.tone === 'danger')
    ).toBe(true);
    expect(cards.find((card) => card.key === 'result-ready')?.tone).toBe('danger');
  });

  it('filters patients by workflow and search text, excluding drafts', () => {
    const { component } = createComponent();
    component.patients = [
      { id: 1, nome: 'Ana Silva', statusResultado: 'Rascunho' },
      { id: 2, nome: 'Bruno Lima', statusResultado: 'Pendente' },
      { id: 3, nome: 'Carla Souza', dataSaidaEstoque: '2026-09-01', statusResultado: 'Pendente' }
    ];
    component.searchTerm = 'bruno';
    expect(component.filteredPatients.map((patient) => patient.id)).toEqual([2]);

    component.searchTerm = '';
    component.selectedWorkflowFilters = ['delivered'];
    expect(component.filteredPatients.map((patient) => patient.id)).toEqual([3]);
  });

  it('toggles a workflow card filter and clears when all workflow cards are selected', () => {
    const { component } = createComponent();
    const filterCard = component.workflowCards.find((card) => card.key === 'stock-left');
    expect(filterCard).toBeDefined();
    if (!filterCard) return;
    component.toggleWorkflowCard(filterCard);
    expect(component.isCardSelected(filterCard)).toBe(true);
    expect(component.getCardClass(filterCard)).toContain('is-active');
    expect(component.getCardClass(component.workflowCards[0])).not.toContain('is-filter-card');
    const filterCards = component.workflowCards.filter((card) => card.filterKey);
    component.selectedWorkflowFilters = filterCards.slice(0, -1).map((card) => card.filterKey!);
    component.toggleWorkflowCard(filterCards.at(-1)!);
    expect(component.selectedWorkflowFilters).toEqual([]);
    component.toggleWorkflowCard(filterCard);
    component.toggleWorkflowCard(filterCard);
    expect(component.selectedWorkflowFilters).toEqual([]);
    component.toggleWorkflowCard(component.workflowCards[0]);
    expect(component.selectedWorkflowFilters).toEqual([]);
  });

  it('opens and closes the patient drawer consistently', () => {
    const { component, cdr } = createComponent();
    const patient = { id: 7, nome: 'Paciente', statusResultado: 'Pendente' };
    component.openDrawer(patient);
    expect(component.selectedPatient).toBe(patient);
    expect(component.drawerEditMode).toBe(false);
    expect(component.drawerTimeline.length).toBeGreaterThan(0);
    expect(component.getStatusMeta(patient).key).toBe('stock-left');
    component.toggleDrawerEdit();
    expect(component.drawerEditMode).toBe(true);
    component.toggleDrawerEdit();
    expect(component.drawerEditMode).toBe(false);
    component.toggleDrawerEdit();
    expect(component.drawerEditMode).toBe(true);
    component.toggleDrawerEdit();
    expect(component.drawerEditMode).toBe(false);
    component.closeDrawer();
    expect(component.selectedPatient).toBeUndefined();
    expect(component.drawerTimeline).toEqual([]);
    expect(cdr.markForCheck).toHaveBeenCalled();
  });

  it('maps every timeline stage, icon, state and date label', () => {
    const { component } = createComponent();
    const keys = ['stock-left', 'delivered', 'collection-in-progress', 'collection-done', 'in-hand-br', 'sent-luminara', 'result-ready'] as const;
    expect(keys.map((key) => component.getTimelineStageLabel(key))).toEqual(['Etapa 1', 'Etapa 2', 'Etapa 3', 'Etapa 4', 'Etapa 5', 'Etapa 6', 'Etapa 7']);
    expect(keys.map((key) => component.getTimelineIcon(key))).toEqual(['📦', '👤', '🧪', '✅', 'BR', '✈️', '📊']);
    expect(['completed', 'overdue', 'current', 'upcoming'].map((state) => component.getTimelineStateLabel(state as never)))
      .toEqual(['Concluído', 'Atrasado', 'Em andamento', 'Pendente']);
    expect(component.getInitial('  ana')).toBe('A');
    expect(component.getInitial('')).toBe('P');
    expect(component.formatDate()).toBe('—');
    expect(component.formatDateTime()).toBe('—');
  });

  it('updates timeline fields and clears later stages when an earlier stage becomes pending', () => {
    const { component } = createComponent();
    component.drawerModel.dataSaidaEstoque = '2026-09-01T10:00';
    component.drawerModel.dataEntrega = '2026-09-02T10:00';
    component.drawerModel.dataResultadoPronto = '2026-09-03T10:00';
    component.onTimelineStateChange('stock-left', 'pending');
    expect(component.stagePending.stockLeft).toBe(true);
    expect(component.drawerModel.dataSaidaEstoque).toBe('');
    expect(component.drawerModel.dataEntrega).toBe('');
    expect(component.drawerModel.dataResultadoPronto).toBe('');
    component.onTimelineDateInput('sent-luminara', '2026-09-04T10:00');
    expect(component.getTimelineDateInput('sent-luminara')).toBe('2026-09-04T10:00');
    expect(component.isTimelinePending('sent-luminara')).toBe(false);
  });

  it('opens, cancels, and validates completion of a timeline editor', () => {
    const { component } = createComponent();
    component.saveTimelineEditor();
    expect(component.timelineEditorKey).toBeUndefined();
    component.stagePending.stockLeft = true;
    component.openTimelineEditor('delivered');
    expect(component.isTimelineEditorOpen('delivered')).toBe(true);
    component.saveTimelineEditor();
    expect(component.drawerError).toContain('etapa 1');
    expect(component.isTimelineEditorOpen('delivered')).toBe(true);
    component.cancelTimelineEditor();
    expect(component.isTimelineEditorOpen('delivered')).toBe(false);
    component.stagePending.stockLeft = false;
    component.openTimelineEditor('stock-left');
    component.timelineEditorStatus = 'completed';
    component.saveTimelineEditor();
    expect(component.isTimelineEditorOpen('stock-left')).toBe(false);
  });

  it('applies pending timeline edits without a selected patient and exits cleanly', () => {
    const { component, patientService } = createComponent();
    component.openTimelineEditor('delivered');
    component.timelineEditorStatus = 'pending';
    component.saveTimelineEditor();
    expect(component.timelineEditorKey).toBeUndefined();
    expect(patientService.update).not.toHaveBeenCalled();
  });

  it('submits timeline updates and exposes API completion state', () => {
    const { component, patientService } = createComponent();
    component.selectedPatient = { id: 12, nome: 'Paciente', statusResultado: 'Pendente' };
    component.drawerModel.dataSaidaEstoque = '2026-09-01T10:00';
    component.stagePending = { stockLeft: false, delivered: true, collectionInProgress: true, collectionDone: true, inHandBr: true, sentLuminara: true, resultReady: true };
    component.applyTimelineChanges();
    expect(patientService.update).toHaveBeenCalledWith(12, expect.objectContaining({ statusResultado: 'Pendente' }));
    expect(component.savingDrawer).toBe(false);
    expect(component.drawerActionMessage).toBe('Linha do tempo atualizada.');
    expect(component.drawerTimeline.find((item) => item.state === 'current')?.key).toBe('delivered');
  });

  it('completes the current pending stage and advances timeline', () => {
    const { component, patientService } = createComponent();
    component.selectedPatient = { id: 13, nome: 'Paciente', statusResultado: 'Coleta em processo' };
    component.drawerModel.dataSaidaEstoque = '2026-09-01T10:00';
    component.drawerModel.dataEntrega = '2026-09-02T10:00';
    component.drawerModel.dataColetaProcesso = '2026-09-03T10:00';
    component.drawerModel.dataColetaRealizada = '';
    component.drawerCompleteDate = '2026-09-04T10:00';
    component.stagePending = { stockLeft: false, delivered: false, collectionInProgress: false, collectionDone: true, inHandBr: true, sentLuminara: true, resultReady: true };

    component.markAsCompleted();

    expect(patientService.update).toHaveBeenCalledWith(13, expect.objectContaining({
      nome: 'Paciente',
      dataColetaRealizada: '2026-09-04T10:00',
      dataColetaProcesso: '2026-09-03T10:00',
      dataEntrega: '2026-09-02T10:00',
      dataSaidaEstoque: '2026-09-01T10:00'
    }));
    expect(component.drawerTimeline.find((item) => item.state === 'current')?.key).toBe('in-hand-br');
  });

  it('guards save and completion operations when no patient is selected', () => {
    const { component, patientService } = createComponent();
    component.saveDrawer();
    component.markAsCompleted();
    expect(patientService.update).not.toHaveBeenCalled();
    expect(component.savingDrawer).toBe(false);
  });

  it('reads and edits every timeline date field', () => {
    const { component } = createComponent();
    const keys = ['stock-left', 'delivered', 'collection-in-progress', 'collection-done', 'in-hand-br', 'sent-luminara', 'result-ready'] as const;
    keys.forEach((key, index) => {
      component.onTimelineDateInput(key, `2026-09-0${index + 1}T10:00`);
      expect(component.getTimelineDateInput(key)).toBe(`2026-09-0${index + 1}T10:00`);
      expect(component.isTimelinePending(key)).toBe(false);
      component.onTimelineDateInput(key, '');
      expect(component.isTimelinePending(key)).toBe(true);
    });
    component.onDrawerPhoneInput('(11) 98765-4321');
    component.onDrawerTrackInput('aa123456789br');
    expect(component.drawerModel.telefone).toBe('11987654321');
    expect(component.drawerModel.codigoRastreio).toBe('AA123456789BR');
  });

  it('clears downstream timeline data when a later stage is marked pending', () => {
    const { component } = createComponent();
    component.drawerModel.dataColetaRealizada = 'done';
    component.drawerModel.dataEmMaoBrasil = 'received';
    component.drawerModel.dataEnviadoLuminara = 'sent';
    component.drawerModel.dataResultadoPronto = 'result';
    component.onTimelineStateChange('collection-done', 'pending');
    expect(component.drawerModel.dataColetaRealizada).toBe('');
    expect(component.drawerModel.dataEmMaoBrasil).toBe('');
    expect(component.drawerModel.dataEnviadoLuminara).toBe('');
    expect(component.drawerModel.dataResultadoPronto).toBe('');
    component.onTimelineStateChange('result-ready', 'completed');
    expect(component.stagePending.resultReady).toBe(false);
  });

  it('marks every individual timeline stage pending and clears its date', () => {
    const { component } = createComponent();
    const dates = ['dataSaidaEstoque', 'dataEntrega', 'dataColetaProcesso', 'dataColetaRealizada', 'dataEmMaoBrasil', 'dataEnviadoLuminara', 'dataResultadoPronto'] as const;
    const keys = ['stock-left', 'delivered', 'collection-in-progress', 'collection-done', 'in-hand-br', 'sent-luminara', 'result-ready'] as const;
    dates.forEach((field) => { component.drawerModel[field] = 'date'; });
    keys.forEach((key) => component.onTimelineStateChange(key, 'pending'));
    dates.forEach((field) => expect(component.drawerModel[field]).toBe(''));
    expect(Object.values(component.stagePending).every(Boolean)).toBe(true);
  });

  it('blocks completion of later timeline stages until prerequisites are done', () => {
    const { component } = createComponent();
    const cases = [
      ['delivered', { stockLeft: true }, 'etapa 1'],
      ['collection-in-progress', { delivered: true }, 'etapas 1 e 2'],
      ['collection-done', { collectionInProgress: true }, 'etapas anteriores'],
      ['in-hand-br', { collectionDone: true }, 'etapas anteriores'],
      ['sent-luminara', { inHandBr: true }, 'etapas anteriores'],
      ['result-ready', { sentLuminara: true }, 'etapas anteriores']
    ] as const;
    for (const [key, pending, expected] of cases) {
      component.stagePending = { stockLeft: false, delivered: false, collectionInProgress: false, collectionDone: false, inHandBr: false, sentLuminara: false, resultReady: false, ...pending };
      component.openTimelineEditor(key);
      component.timelineEditorStatus = 'completed';
      component.saveTimelineEditor();
      expect(component.drawerError).toContain(expected);
    }
  });

  it('saves drawer data, rejects an empty name, and handles server failure', () => {
    const { component, patientService } = createComponent();
    component.selectedPatient = { id: 22, nome: 'Nome existente', statusResultado: 'Pendente' };
    component.drawerModel.nome = '   ';
    component.saveDrawer();
    expect(component.drawerError).toBe('Informe o nome do paciente.');
    expect(patientService.update).not.toHaveBeenCalled();

    component.drawerModel.nome = ' Nome corrigido ';
    component.saveDrawer();
    expect(patientService.update).toHaveBeenCalledWith(22, expect.objectContaining({ nome: 'Nome corrigido' }));
    expect(component.drawerEditMode).toBe(false);
    expect(component.drawerActionMessage).toBe('Dados atualizados com sucesso.');
  });

  it('concludes final stage and avoids update when workflow is already complete', () => {
    const { component, patientService } = createComponent();
    component.selectedPatient = { id: 15, nome: 'Paciente', kitEntregueHoje: 'sim' };
    component.stagePending = { stockLeft: false, delivered: false, collectionInProgress: false, collectionDone: false, inHandBr: false, sentLuminara: false, resultReady: true };
    component.markAsCompleted();
    expect(patientService.update).toHaveBeenCalledWith(15, expect.objectContaining({
      nome: 'Paciente',
      statusResultado: 'Resultado pronto'
    }));
    expect(component.drawerActionMessage).toBe('Etapa 7 marcada como concluída.');

    patientService.update.mockClear();
    component.stagePending = { stockLeft: false, delivered: false, collectionInProgress: false, collectionDone: false, inHandBr: false, sentLuminara: false, resultReady: false };
    component.markAsCompleted();
    expect(patientService.update).not.toHaveBeenCalled();
    expect(component.drawerActionMessage).toBe('Todas as etapas já estão concluídas.');
  });

  it('filters out drafts and derives completed history from full timelines', () => {
    const { component } = createComponent();
    component.patients = [
      { id: 1, nome: 'Draft', statusResultado: 'Rascunho' },
      { id: 2, nome: 'Complete', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '5', dataEnviadoLuminara: '6', statusResultado: 'Resultado pronto' },
      { id: 3, nome: 'Partial', dataSaidaEstoque: '1' }
    ];
    expect(component.filteredPatients.map((patient) => patient.id)).toEqual([3, 2]);
    expect(component.completedHistory.map((patient) => patient.id)).toEqual([2]);
    expect(component.isCardSelected(component.workflowCards[0])).toBe(false);
  });

  it('sorts completed history and copies codes when clipboard is available', () => {
    const { component } = createComponent();
    const completed = (id: number, updatedAt: string) => ({ id, nome: `P${id}`, dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '5', dataEnviadoLuminara: '6', statusResultado: 'Resultado pronto', atualizadoEm: updatedAt });
    component.patients = [completed(1, '2026-01-01'), completed(2, '2026-02-01')];
    expect(component.completedHistory.map((patient) => patient.id)).toEqual([1, 2]);
    expect(component.formatDate('2026-09-23T12:00:00')).toContain('23/09/2026');
    expect(component.formatDateTime('2026-09-23T12:00:00')).toContain('23/09/2026');

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    component.selectedPatient = { id: 3, nome: 'P', codigoIdentificacao: '12345678901234', codigoRastreio: 'AA123456789BR' };
    component.copyCodeId();
    component.copyRastreio();
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(component.drawerActionMessage).toBe('Código de rastreio copiado.');
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('opens and closes completed history modal and opens drawer from modal list', () => {
    const { component } = createComponent();
    const completed = (id: number) => ({
      id,
      nome: `Paciente ${id}`,
      dataSaidaEstoque: '1',
      dataEntrega: '2',
      dataColetaProcesso: '3',
      dataColetaRealizada: '4',
      dataEmMaoBrasil: '5',
      dataEnviadoLuminara: '6',
      statusResultado: 'Resultado pronto'
    });
    component.patients = [completed(1), completed(2)];
    expect(component.completedHistoryAll.length).toBe(2);
    expect(component.completedHistoryModalVisible).toBe(false);

    component.openCompletedHistoryModal();
    expect(component.completedHistoryModalVisible).toBe(true);

    component.openDrawerFromCompletedHistory(component.completedHistoryAll[0]);
    expect(component.completedHistoryModalVisible).toBe(false);
    expect(component.selectedPatient?.id).toBe(1);

    component.closeCompletedHistoryModal();
    expect(component.completedHistoryModalVisible).toBe(false);
  });

  it('opens and closes stock modal only when there are products in alert', () => {
    const { component } = createComponent();
    component.lowStockProducts = [];
    component.openStockProductsModal();
    expect(component.stockProductsModalVisible).toBe(false);

    component.lowStockProducts = [{ id: 1, nome: 'Kit A', estoqueAtual: 5, estoqueMinimo: 5 } as never];
    component.openStockProductsModal();
    expect(component.stockProductsModalVisible).toBe(true);
    component.closeStockProductsModal();
    expect(component.stockProductsModalVisible).toBe(false);
  });

  it('returns early when clipboard is unavailable and clears every pending stage from model', () => {
    const { component } = createComponent();
    component.selectedPatient = { id: 3, nome: 'P', codigoIdentificacao: '123', codigoRastreio: 'AA123456789BR' };
    component.copyCodeId();
    component.copyRastreio();
    const applyPending = (component as unknown as { applyStagePendingToModel: () => void }).applyStagePendingToModel.bind(component);
    component.drawerModel.dataSaidaEstoque = 'date';
    component.drawerModel.dataEntrega = 'date';
    component.drawerModel.dataColetaProcesso = 'date';
    component.drawerModel.dataColetaRealizada = 'date';
    component.drawerModel.dataEmMaoBrasil = 'date';
    component.drawerModel.dataEnviadoLuminara = 'date';
    component.drawerModel.dataResultadoPronto = 'date';
    component.stagePending = { stockLeft: true, delivered: true, collectionInProgress: true, collectionDone: true, inHandBr: true, sentLuminara: true, resultReady: true };
    applyPending();
    expect([component.drawerModel.dataSaidaEstoque, component.drawerModel.dataEntrega, component.drawerModel.dataColetaProcesso,
      component.drawerModel.dataColetaRealizada, component.drawerModel.dataEmMaoBrasil, component.drawerModel.dataEnviadoLuminara,
      component.drawerModel.dataResultadoPronto]).toEqual(['', '', '', '', '', '', '']);
    expect(component.drawerModel.kitEntregueHoje).toBe('nao');
  });

  it('handles timeline and drawer server errors without leaving a saving state', () => {
    const { component, patientService } = createComponent();
    patientService.update.mockReturnValue(throwError(() => new Error('Backend offline')));
    component.selectedPatient = { id: 60, nome: 'P', statusResultado: 'Pendente' };
    component.applyTimelineChanges();
    expect(component.drawerError).toBe('Backend offline');
    expect(component.savingDrawer).toBe(false);

    component.drawerModel.nome = 'Paciente';
    component.saveDrawer();
    expect(component.drawerError).toBe('Backend offline');
    expect(component.savingDrawer).toBe(false);

    component.stagePending = { stockLeft: false, delivered: false, collectionInProgress: false, collectionDone: true, inHandBr: true, sentLuminara: true, resultReady: true };
    component.markAsCompleted();
    expect(component.drawerError).toBe('Backend offline');
    expect(component.savingDrawer).toBe(false);
  });

  it('returns drawer defaults and uses the system clock when completion date is omitted', () => {
    const { component, patientService } = createComponent();
    expect(component.getTimelineDateInput('result-ready')).toBe('');
    component.selectedPatient = { id: 61, nome: 'P' };
    component.drawerCompleteDate = '';
    component.stagePending = { stockLeft: false, delivered: false, collectionInProgress: false, collectionDone: true, inHandBr: true, sentLuminara: true, resultReady: true };
    component.markAsCompleted();
    const sent = patientService.update.mock.calls.at(-1)?.[1];
    expect(sent?.dataColetaRealizada).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(component.drawerCompleteDate).toBe('');
    expect(component.drawerModel.nome).toBe('P');
  });

  it('derives drawer status from each completed stage', () => {
    const { component } = createComponent();
    const resolveStatus = (component as unknown as { resolveStatusFromDrawer: () => string }).resolveStatusFromDrawer.bind(component);
    const cases = [
      [{ resultReady: false }, {}, 'Resultado pronto'],
      [{ resultReady: true, sentLuminara: false }, { dataEnviadoLuminara: 'data' }, 'Enviado para Centro de Amostras Luminara'],
      [{ resultReady: true, sentLuminara: true, inHandBr: false }, { dataEmMaoBrasil: 'data' }, 'Em mão Centro de Amostras Brasil'],
      [{ resultReady: true, sentLuminara: true, inHandBr: true, collectionDone: false }, { dataColetaRealizada: 'data' }, 'Coleta realizada'],
      [{ resultReady: true, sentLuminara: true, inHandBr: true, collectionDone: true, collectionInProgress: false }, { dataColetaProcesso: 'data' }, 'Coleta em processo'],
      [{ resultReady: true, sentLuminara: true, inHandBr: true, collectionDone: true, collectionInProgress: true, delivered: false }, { dataEntrega: 'data' }, 'Pendente']
    ] as const;
    for (const [pending, model, expected] of cases) {
      component.stagePending = { stockLeft: false, delivered: true, collectionInProgress: true, collectionDone: true, inHandBr: true, sentLuminara: true, resultReady: true, ...pending };
      component.drawerModel = { ...component.drawerModel, ...model };
      expect(resolveStatus()).toBe(expected);
    }
  });

  it('allows each timeline stage to complete when all prerequisites are complete', () => {
    const { component } = createComponent();
    component.stagePending = { stockLeft: false, delivered: false, collectionInProgress: false, collectionDone: false, inHandBr: false, sentLuminara: false, resultReady: false };
    const canComplete = (component as unknown as { canCompleteTimelineStage: (key: string) => boolean }).canCompleteTimelineStage.bind(component);
    for (const key of ['stock-left', 'delivered', 'collection-in-progress', 'collection-done', 'in-hand-br', 'sent-luminara', 'result-ready']) {
      expect(canComplete(key), key).toBe(true);
    }
  });

  it('converts valid, empty, and ISO-like timeline dates into input values', () => {
    const { component } = createComponent();
    const convert = (component as unknown as { toDateTimeInputValue: (value?: string) => string }).toDateTimeInputValue.bind(component);
    expect(convert()).toBe('');
    expect(convert('bad-date')).toBe('');
    expect(convert('2026-09-23T12:30')).toBe('2026-09-23T12:30');
    expect(convert('2026-09-23T12:30:00Z')).toMatch(/^2026-09-23T/);
    expect(convert('2026-13-99T99:99')).toBe('2026-13-99T99:99');
  });
});
