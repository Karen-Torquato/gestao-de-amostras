import '@angular/compiler';
import { ChangeDetectorRef, DestroyRef, ElementRef } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { EstoqueService } from '../../services/estoque.service';
import { ModalService } from '../../services/modal.service';
import { NovoPacienteService } from '../../services/novo-paciente.service';
import { ProdutoService } from '../../services/produto.service';
import { NovoPacienteComponent } from './novo-paciente.component';

function createComponent(confirmation = true) {
  const patientService = { registros$: new BehaviorSubject([]), create: vi.fn(() => of({ id: 5, nome: 'Paciente' })), update: vi.fn(() => of({ id: 5, nome: 'Paciente' })), loadAll: vi.fn(() => of([])), getById: vi.fn(() => of({ id: 5, nome: 'Paciente', statusResultado: 'Pendente' })) };
  const stockService = { totalKits$: new BehaviorSubject(10), loadEstoque: vi.fn(() => of({ totalKits: 10 })), refreshAfterPatientChange: vi.fn(() => of({})) };
  const productService = { produtos$: new BehaviorSubject([]), loadAll: vi.fn(() => of([])) };
  const route = { queryParamMap: of({ get: () => null }) };
  const router = { navigate: vi.fn() };
  const modal = { confirm: vi.fn(() => Promise.resolve(confirmation)) };
  const cdr = { markForCheck: vi.fn() };
  const elementRef = { nativeElement: { querySelector: vi.fn() } };
  const destroyRef = { destroyed: false, onDestroy: () => () => undefined } as DestroyRef;
  const component = new NovoPacienteComponent(
    patientService as unknown as NovoPacienteService,
    stockService as unknown as EstoqueService,
    productService as unknown as ProdutoService,
    route as unknown as ActivatedRoute,
    router as unknown as Router,
    modal as unknown as ModalService,
    cdr as unknown as ChangeDetectorRef,
    elementRef as unknown as ElementRef<HTMLElement>,
    destroyRef
  );
  return { component, patientService, stockService, productService, route, router, modal, cdr, elementRef, records$: patientService.registros$ };
}

describe('NovoPacienteComponent', () => {
  it('normalizes patient name, phone and tracking inputs', () => {
    const { component } = createComponent();
    component.onNomeInput('  mARIA da SILVA ');
    component.onTelefoneInput('(00) 98765-4321');
    component.onRastreioInput('aa123456789br');
    expect(component.model.nome).toBe('Maria Da Silva');
    expect(component.model.telefone).toBe('00987654321');
    expect(component.model.codigoRastreio).toBe('AA123456789BR');
    component.model.observacoes = '  coleta ESPECIAL ';
    component.onObservacaoInput();
    expect(component.model.observacoes).toBe('Coleta especial');
  });

  it('shows overdue field only for undelivered kits with a past estimate', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-23T12:00:00'));
    const { component } = createComponent();
    component.model.kitEntregueHoje = 'nao';
    component.model.dataPrevisao = '2026-09-20';
    component.model.atrasado = true;
    component.checkShowAtrasadoField();
    expect(component.showAtrasadoField).toBe(true);
    component.model.kitEntregueHoje = 'sim';
    component.checkShowAtrasadoField();
    expect(component.showAtrasadoField).toBe(false);
    expect(component.model.atrasado).toBeUndefined();
    vi.useRealTimers();
  });

  it('recalculates kit quantity from ordered products', () => {
    const { component } = createComponent();
    component.produtos = [{ id: 7, nome: 'Kit', codigoProduto: '05', codigoSerie: 'A', ultimaSequencia: 2 }] as never[];
    component.pedidoItens = [{ produtoId: 7, quantidade: 2 }, { produtoId: 7, quantidade: 3 }];
    component.recalcularQuantidade();
    expect(component.model.quantidadeKits).toBe(5);

    component.pedidoItens = [];
    component.recalcularQuantidade();
    expect(component.model.quantidadeKits).toBe(1);
  });

  it('rejects active save when mandatory data and products are absent', async () => {
    const { component, modal, patientService, elementRef } = createComponent();
    component.saveActive();
    await Promise.resolve();
    expect(component.actionError).toContain('Revise os campos obrigatórios');
    expect(component.errors.nome).toBeDefined();
    expect(component.errors.telefone).toBeDefined();
    expect(component.errors.pedidoItens).toBeDefined();
    expect(modal.confirm).not.toHaveBeenCalled();
    expect(patientService.create).not.toHaveBeenCalled();
    expect(elementRef.nativeElement.querySelector).toHaveBeenCalled();
  });

  it('clears prediction and overdue fields when kit is already delivered', () => {
    const { component } = createComponent();
    component.model.dataPrevisao = '2999-12-31';
    component.model.atrasado = true;
    component.model.kitEntregueHoje = 'sim';
    component.onKitEntregueChange();
    expect(component.model.dataPrevisao).toBe('');
    expect(component.model.atrasado).toBeUndefined();
    expect(component.showAtrasadoField).toBe(false);
    component.model.kitEntregueHoje = 'nao';
    component.model.dataPrevisao = '2999-12-31';
    component.errors.dataPrevisao = 'erro';
    component.errors.atrasado = 'erro';
    component.onKitEntregueChange();
    expect(component.errors.dataPrevisao).toBeUndefined();
    expect(component.errors.atrasado).toBeUndefined();
    component.onDataPrevisaoChange();
    expect(component.showAtrasadoField).toBe(false);
  });

  it('adds and removes order rows while recalculating quantity', () => {
    const { component } = createComponent();
    component.addPedidoItem();
    component.addPedidoItem();
    expect(component.pedidoItens).toHaveLength(2);
    component.pedidoItens[0] = { produtoId: 1, quantidade: 2 };
    component.pedidoItens[1] = { produtoId: 2, quantidade: 3 };
    component.removePedidoItem(0);
    expect(component.pedidoItens).toHaveLength(1);
    expect(component.model.quantidadeKits).toBe(3);
  });

  it('filters saved and active patients by search query', () => {
    const { component } = createComponent();
    component.savedDrafts = [{ id: 1, nome: 'Rascunho Ana', statusResultado: 'Rascunho' }];
    component.activePatients = [
      { id: 2, nome: 'Bruno', telefone: '00000000000', statusResultado: 'Pendente' },
      { id: 3, nome: 'Carla Souza', telefone: '00888880000', atualizadoEm: '2026-09-21', statusResultado: 'Pendente' },
      { id: 4, nome: 'Carla Lima', telefone: '00777770000', atualizadoEm: '2026-09-22', statusResultado: 'Pendente' }
    ];
    component.patientsSearch = 'carla';
    expect(component.filteredPatients.map((patient) => patient.id)).toEqual([4, 3]);
    component.patientsSearch = '';
    expect(component.filteredPatients.map((patient) => patient.id)).toEqual([4, 3, 2]);
    expect(component.filteredDrafts.map((patient) => patient.id)).toEqual([1]);
  });

  it('routes saved records to edit and loads an unsaved draft locally', () => {
    const { component, router, patientService } = createComponent();
    component.loadDraft({ id: 5, nome: 'Saved', statusResultado: 'Rascunho' });
    expect(router.navigate).toHaveBeenCalled();
    component.openPatient({ id: 8, nome: 'Existing' });
    expect(router.navigate).toHaveBeenCalledTimes(2);
    component.loadDraft({ nome: 'Local draft', statusResultado: 'Rascunho' });
    expect(component.model.nome).toBe('Local draft');
    expect(component.isCurrentRecord({ id: undefined, nome: 'draft' })).toBe(false);
    expect(patientService.getById).not.toHaveBeenCalled();
  });

  it('opens and closes draft/patient list modals and closes after selecting item', () => {
    const { component } = createComponent();
    const draft = { id: 5, nome: 'Rascunho 5', statusResultado: 'Rascunho' };
    const patient = { id: 8, nome: 'Paciente 8', statusResultado: 'Pendente' };

    component.openDraftsModal();
    expect(component.draftsModalVisible).toBe(true);
    component.selectDraftFromModal(draft as never);
    expect(component.draftsModalVisible).toBe(false);

    component.openPatientsModal();
    expect(component.patientsModalVisible).toBe(true);
    component.selectPatientFromModal(patient as never);
    expect(component.patientsModalVisible).toBe(false);
  });

  it('saves valid active patient only after confirmation', async () => {
    const { component, patientService, modal, stockService } = createComponent();
    component.model = {
      nome: '  Ana  ', cpf: '000.000.000-00', telefone: '00000000000',
      quantidadeKits: 2, kitEntregueHoje: 'sim', statusResultado: 'Pendente', codigoIdentificacao: 'PAC-001'
    };
    component.pedidoItens = [{ produtoId: 3, quantidade: 2 }];
    component.saveActive();
    await Promise.resolve();
    expect(modal.confirm).toHaveBeenCalledOnce();
    expect(patientService.create).toHaveBeenCalledWith(expect.objectContaining({
      nome: '  Ana  ', itensPedido: [{ produtoId: 3, quantidade: 2 }], statusResultado: 'Coleta em processo'
    }));
    expect(stockService.refreshAfterPatientChange).toHaveBeenCalledOnce();
    expect(component.saving).toBe(false);
  });

  it('reports active-save API failures and restores saving state', async () => {
    const { component, patientService } = createComponent();
    patientService.create.mockReturnValue(throwError(() => new Error('Falha ativa')));
    component.model = { nome: 'Ana', cpf: '000.000.000-00', telefone: '00000000000', quantidadeKits: 1, kitEntregueHoje: 'sim', codigoIdentificacao: 'PAC-002' };
    component.pedidoItens = [{ produtoId: 2, quantidade: 1 }];
    component.saveActive();
    await Promise.resolve();
    expect(component.actionError).toBe('Falha ativa');
    expect(component.actionMessage).toBe('');
    expect(component.saving).toBe(false);
  });

  it('does not save active patient when confirmation is declined', async () => {
    const { component, patientService } = createComponent(false);
    component.model = {
      nome: 'Ana', cpf: '000.000.000-00', telefone: '00000000000',
      quantidadeKits: 1, kitEntregueHoje: 'sim', statusResultado: 'Pendente', codigoIdentificacao: 'PAC-003'
    };
    component.pedidoItens = [{ produtoId: 3, quantidade: 1 }];
    component.saveActive();
    await Promise.resolve();
    expect(patientService.create).not.toHaveBeenCalled();
    expect(component.saving).toBe(false);
  });

  it('saves a draft and chooses update for an existing draft', () => {
    const { component, patientService } = createComponent();
    component.model.nome = 'Rascunho novo';
    component.saveDraft();
    expect(patientService.create).toHaveBeenCalledWith(expect.objectContaining({ statusResultado: 'Rascunho' }));
    expect(component.actionMessage).toBe('Rascunho salvo com sucesso.');

    component.saveDraft();
    expect(patientService.update).toHaveBeenCalledWith(5, expect.objectContaining({ statusResultado: 'Rascunho' }));
  });

  it('restores order items when opening a saved patient', () => {
    const { component } = createComponent();
    component.openPatient({ nome: 'Pessoa de teste', itensPedido: [{ produtoId: 7, quantidade: 2 }] });
    expect(component.pedidoItens).toEqual([{ produtoId: 7, quantidade: 2 }]);
  });

  it('does not silently discard incomplete order rows from a draft', () => {
    const { component, patientService } = createComponent();
    component.model.nome = 'Pessoa de teste';
    component.pedidoItens = [{ produtoId: null, quantidade: 1 }];
    component.saveDraft();
    expect(patientService.create).not.toHaveBeenCalled();
    expect(component.actionError).toContain('itens incompletos');
  });

  it('formats date and exposes status metadata for drafts and active patients', () => {
    const { component } = createComponent();
    expect(component.formatDateTime()).toBe('');
    expect(component.formatDateTime('2026-09-23T12:00:00')).toContain('23/09/2026');
    expect(component.getStatusMeta({ nome: 'Draft', statusResultado: 'Rascunho' }).label).toBe('Rascunho');
    expect(component.getStatusMeta({ nome: 'Active', statusResultado: 'Pendente' }).key).toBe('stock-left');
  });

  it('shows a draft persistence error and clears success feedback', () => {
    const { component, patientService } = createComponent();
    patientService.create.mockReturnValue(throwError(() => new Error('Falha no rascunho')));
    component.actionMessage = 'mensagem anterior';
    component.model.nome = 'Draft';
    component.saveDraft();
    expect(component.actionError).toBe('Falha no rascunho');
    expect(component.actionMessage).toBe('');
    expect(component.saving).toBe(false);
  });

  it.each([
    [{ nome: '', cpf: '000.000.000-00', telefone: '00000000000', quantidadeKits: 1, kitEntregueHoje: 'sim', codigoIdentificacao: 'PAC-004' }, 'nome'],
    [{ nome: 'Ana', cpf: '000.000.000-00', telefone: '123', quantidadeKits: 1, kitEntregueHoje: 'sim', codigoIdentificacao: 'PAC-005' }, 'telefone'],
    [{ nome: 'Ana', cpf: '000.000.000-00', telefone: '00000000000', quantidadeKits: 1, kitEntregueHoje: '', codigoIdentificacao: 'PAC-006' }, 'kitEntregueHoje']
  ])('marks invalid active patient field %#', async (model, expectedField) => {
    const { component, patientService } = createComponent();
    component.model = model as never;
    component.saveActive();
    await Promise.resolve();
    expect(component.errors[expectedField as keyof typeof component.errors]).toBeDefined();
    expect(patientService.create).not.toHaveBeenCalled();
  });

  it('validates incomplete order rows and invalid tracking code', async () => {
    const { component, patientService } = createComponent();
    component.model = { nome: 'Ana', cpf: '000.000.000-00', telefone: '00000000000', quantidadeKits: 1, kitEntregueHoje: 'sim', codigoRastreio: 'inválido', codigoIdentificacao: 'PAC-007' };
    component.pedidoItens = [{ produtoId: null, quantidade: 1 }];
    component.saveActive();
    await Promise.resolve();
    expect(component.errors.pedidoItens).toBeDefined();
    expect(component.errors.codigoRastreio).toBeDefined();
    expect(patientService.create).not.toHaveBeenCalled();
  });

  it('detects overdue status and edit identity', () => {
    const { component } = createComponent();
    component.model = { nome: 'Ana', cpf: '000.000.000-00', telefone: '00000000000', quantidadeKits: 1, kitEntregueHoje: 'nao', dataPrevisao: '2020-01-01', codigoIdentificacao: 'PAC-008' };
    component.saveActive();
    expect(component.errors.atrasado).toBeDefined();

    component.isEdit = true;
    component.pacienteId = 8;
    expect(component.isCurrentRecord({ id: 8, nome: 'Ana' })).toBe(true);
    expect(component.isCurrentRecord({ id: 9, nome: 'Outra' })).toBe(false);
  });

  it('requires an estimate for an undelivered kit and an overdue decision for past estimates', async () => {
    const { component, patientService } = createComponent();
    component.model = { nome: 'Ana', cpf: '000.000.000-00', telefone: '00000000000', quantidadeKits: 1, kitEntregueHoje: 'nao', codigoIdentificacao: 'PAC-009' };
    component.pedidoItens = [{ produtoId: 2, quantidade: 1 }];
    component.saveActive();
    await Promise.resolve();
    expect(component.errors.dataPrevisao).toBeDefined();
    expect(patientService.create).not.toHaveBeenCalled();

    component.model.dataPrevisao = '2020-01-01';
    component.saveActive();
    await Promise.resolve();
    expect(component.errors.atrasado).toBeDefined();
    expect(patientService.create).not.toHaveBeenCalled();
  });

  it('rejects invalid kit quantity independently of other fields', async () => {
    const { component } = createComponent();
    component.model = { nome: 'Ana', cpf: '000.000.000-00', telefone: '00000000000', quantidadeKits: 0, kitEntregueHoje: 'sim', codigoIdentificacao: 'PAC-010' };
    component.pedidoItens = [{ produtoId: 2, quantidade: 1 }];
    component.saveActive();
    await Promise.resolve();
    expect(component.errors.quantidadeKits).toBeDefined();
  });

  it('loads a patient locally and cancel clears editor state', () => {
    const { component, router } = createComponent();
    component.openPatient({ id: undefined, nome: 'Local', statusResultado: 'Rascunho' });
    expect(component.model.nome).toBe('Local');
    expect(router.navigate).not.toHaveBeenCalled();
    component.cancelEdit();
    expect(component.isEdit).toBe(false);
    expect(component.model.nome).toBe('');
    expect(router.navigate).toHaveBeenCalled();
  });

  it('initializes service streams and loads query-selected patient into edit mode', () => {
    const { component, route, patientService, stockService, productService, records$ } = createComponent();
    route.queryParamMap = of({ get: (key: string) => key === 'id' ? '5' : null });
    component.ngOnInit();
    expect(productService.loadAll).toHaveBeenCalledOnce();
    expect(patientService.loadAll).toHaveBeenCalledOnce();
    expect(patientService.getById).toHaveBeenCalledWith(5);
    expect(component.isEdit).toBe(true);
    expect(component.pacienteId).toBe(5);
    expect(component.model.nome).toBe('Paciente');
    records$.next([
      { id: 5, nome: 'Editing', codigoIdentificacao: '12345678901234', statusResultado: 'Pendente' },
      { id: 6, nome: 'Draft', statusResultado: 'Rascunho' },
      { id: 7, nome: 'Active', statusResultado: 'Pendente', codigoIdentificacao: '12345678901235' }
    ]);
    expect(component.savedDrafts.map((patient) => patient.id)).toEqual([6]);
    expect(component.activePatients.map((patient) => patient.id)).toEqual([5, 7]);
  });

  it('shows popup with generated identification code after successful active save', async () => {
    const { component, patientService } = createComponent();
    patientService.create.mockReturnValue(of({
      id: 10,
      nome: 'Paciente',
      statusResultado: 'Coleta em processo',
      codigoIdentificacao: '10052026090001'
    }));
    component.model = { nome: 'Ana', cpf: '000.000.000-00', telefone: '00000000000', quantidadeKits: 1, kitEntregueHoje: 'sim', statusResultado: 'Pendente', codigoIdentificacao: 'PAC-011' };
    component.pedidoItens = [{ produtoId: 3, quantidade: 1 }];

    component.saveActive();
    await Promise.resolve();

    expect(component.codigoFinalizadoVisible).toBe(true);
    expect(component.codigoFinalizadoMensagem).toBe('Cadastro concluído. Código de identificação: 10052026090001');
  });

  it('ignores invalid query IDs and clears editor when an edit query is removed', () => {
    const { component, route, patientService } = createComponent();
    route.queryParamMap = of({ get: () => '0' });
    component.ngOnInit();
    expect(patientService.getById).not.toHaveBeenCalled();
    component.isEdit = true;
    component.model.nome = 'Draft';
    route.queryParamMap = of({ get: () => null });
    component.ngOnInit();
    expect(component.model.nome).toBe('');
    expect(component.isEdit).toBe(false);
  });

  it('surfaces draft save errors and preserves only the error state', () => {
    const { component, patientService } = createComponent();
    patientService.create.mockReturnValue(throwError(() => new Error('Falha ao salvar rascunho')));
    component.model.nome = 'Rascunho';
    component.saveDraft();
    expect(component.saving).toBe(false);
    expect(component.actionError).toBe('Falha ao salvar rascunho');
    expect(component.actionMessage).toBe('');
  });

  it('resolves every explicit completion status and kit-delivery fallback', () => {
    const { component } = createComponent();
    const resolveStatus = (component as unknown as { resolveStatusForSave: () => string }).resolveStatusForSave.bind(component);
    for (const status of ['Coleta realizada', 'Em mão Centro de Amostras Brasil', 'Enviado para Centro de Amostras Luminara', 'Resultado pronto']) {
      component.model.statusResultado = status as never;
      expect(resolveStatus()).toBe(status);
    }
    component.model.statusResultado = 'Pendente';
    component.model.kitEntregueHoje = 'sim';
    expect(resolveStatus()).toBe('Coleta em processo');
    component.model.kitEntregueHoje = 'nao';
    expect(resolveStatus()).toBe('Pendente');
  });
});
