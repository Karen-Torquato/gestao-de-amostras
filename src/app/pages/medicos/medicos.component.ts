import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../services/admin.service';
import { Medico, MedicoEstoqueResumo } from '../../models/admin';
import { Produto } from '../../models/produto';
import { ProdutoService } from '../../services/produto.service';
import { extractApiErrorMessage } from '../../shared/api-error';

@Component({
  selector: 'app-medicos',
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page-shell">
      <header class="page-header">
        <div>
          <h1>Médicos</h1>
          <p>Gerencie o cadastro de médicos e o estoque por médico.</p>
        </div>
      </header>

      <div class="panel-grid">
        <article class="panel-card">
          <div class="card-title">{{ medicoEditId != null ? 'Editar médico' : 'Cadastrar médico' }}</div>
          <form class="stack" (ngSubmit)="salvarMedico()">
            <label><span>Nome *</span><input [(ngModel)]="medicoForm.nome" name="medicoNome" /></label>
            <div class="two-cols">
              <label><span>CRM *</span><input [(ngModel)]="medicoForm.crm" (ngModelChange)="medicoForm.crm = formatarCrm($event)" name="medicoCrm" required /></label>
              <label><span>CPF *</span><input [(ngModel)]="medicoForm.cpf" (ngModelChange)="medicoForm.cpf = formatarCpf($event)" name="medicoCpf" maxlength="14" inputmode="numeric" required /></label>
            </div>
            <div class="two-cols">
              <label><span>E-mail</span><input [(ngModel)]="medicoForm.email" (ngModelChange)="medicoForm.email = formatarEmail($event)" name="medicoEmail" /></label>
              <label><span>Telefone</span><input [(ngModel)]="medicoForm.telefone" (ngModelChange)="medicoForm.telefone = formatarTelefone($event)" name="medicoTelefone" /></label>
            </div>
            <label><span>Especialidade *</span><input [(ngModel)]="medicoForm.especialidade" name="medicoEspecialidade" required /></label>
            <div class="two-cols">
              <label class="check"><input type="checkbox" [(ngModel)]="medicoForm.estoquePrivado" name="medicoEstoquePrivado" /> Estoque privado</label>
              <label class="check"><input type="checkbox" [(ngModel)]="medicoForm.ativo" name="medicoAtivo" /> Ativo</label>
            </div>
            <button type="submit">{{ medicoEditId != null ? 'Atualizar' : 'Salvar' }}</button>
            @if (medicoError) { <p class="error">{{ medicoError }}</p> }
          </form>
        </article>

        <article class="panel-card">
          <div class="card-title">Listas de médicos</div>
          <div class="list-actions">
            <button type="button" (click)="abrirListaMedicosModal('ativos')" [disabled]="medicosAtivos.length === 0">
              Ver mais ativos ({{ medicosAtivos.length }})
            </button>
            <button type="button" (click)="abrirListaMedicosModal('inativos')" [disabled]="medicosInativos.length === 0">
              Ver mais inativos ({{ medicosInativos.length }})
            </button>
          </div>
          @if (medicosAtivos.length === 0 && medicosInativos.length === 0) {
            <div class="empty">Nenhum médico cadastrado.</div>
          }
        </article>
      </div>

      @if (estoqueModalVisivel && medicoSelecionado) {
        <div class="modal-overlay" (click)="fecharEstoqueModal()">
          <section class="modal-card" role="dialog" aria-modal="true" [attr.aria-label]="'Estoque de ' + medicoSelecionado.nome" (click)="$event.stopPropagation()">
            <div class="modal-head">
              <div class="card-title">Estoque de {{ medicoSelecionado.nome }}</div>
              <button type="button" class="close-btn" (click)="fecharEstoqueModal()">×</button>
            </div>
            <form class="inline-form" (ngSubmit)="ajustarEstoqueMedico()">
              <label>
                <span>Produto</span>
                <select [(ngModel)]="estoqueForm.produtoId" name="produtoId" required>
                  <option [ngValue]="null">Selecione um produto</option>
                  @for (produto of produtos; track produto.id) {
                    <option [ngValue]="produto.id">{{ produto.nome }} (#{{ produto.id }})</option>
                  }
                </select>
              </label>
              <label><span>Delta</span><input type="number" [(ngModel)]="estoqueForm.delta" name="delta" /></label>
              <label><span>Estoque mínimo</span><input type="number" [(ngModel)]="estoqueForm.estoqueMinimo" name="estoqueMinimo" /></label>
              <button type="submit">Ajustar</button>
            </form>
            <div class="list compact">
              @for (item of estoqueMedico; track item.id) {
                <div class="list-item">
                  <div>
                    <strong>{{ item.produtoNome }}</strong>
                    <small>Produto #{{ item.produtoId }} · Mínimo {{ item.estoqueMinimo ?? 0 }}</small>
                  </div>
                  <span class="badge">{{ item.quantidadeAtual ?? 0 }}</span>
                </div>
              }
              @if (estoqueMedico.length === 0) {
                <div class="empty">Nenhum item de estoque vinculado.</div>
              }
            </div>
            @if (estoqueError) { <p class="error">{{ estoqueError }}</p> }
          </section>
        </div>
      }

      @if (listaModalVisivel) {
        <div class="modal-overlay" (click)="fecharListaMedicosModal()">
          <section class="modal-card" role="dialog" aria-modal="true" [attr.aria-label]="tituloListaModal" (click)="$event.stopPropagation()">
            <div class="modal-head">
              <div class="card-title">{{ tituloListaModal }}</div>
              <button type="button" class="close-btn" (click)="fecharListaMedicosModal()">×</button>
            </div>

            @if (listaModalTipo === 'inativos') {
              <p class="hint">A exclusão definitiva remove o médico e todo o histórico vinculado.</p>
            }

            <div class="list compact">
              @for (medico of medicosListaModal; track medico.id) {
                <div class="list-item">
                  <div>
                    <strong>{{ medico.nome }}</strong>
                    <small>{{ medico.especialidade || 'Sem especialidade' }} · {{ medico.crm || 'CRM pendente' }}</small>
                  </div>
                  <div class="item-actions">
                    @if (listaModalTipo === 'ativos') {
                      <button type="button" (click)="editarMedico(medico); fecharListaMedicosModal()">Editar</button>
                      <button
                        type="button"
                        (click)="abrirEstoqueModal(medico); fecharListaMedicosModal()"
                        [disabled]="!medico.estoquePrivado"
                        [title]="medico.estoquePrivado ? 'Abrir estoque do médico' : 'Ative o estoque privado para liberar este controle'">
                        Estoque
                      </button>
                      <button type="button" class="danger" (click)="removerMedico(medico)">Inativar</button>
                    } @else {
                      <button type="button" (click)="reativarMedico(medico)">Reativar</button>
                      <button type="button" class="danger icon-btn" (click)="excluirDefinitivamenteMedico(medico)" title="Excluir definitivamente" aria-label="Excluir definitivamente">
                        <span aria-hidden="true">🗑</span>
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          </section>
        </div>
      }
    </section>
  `,
  styles: [
    `
      .page-shell { max-width: 1180px; margin: 0 auto; display: grid; gap: 1rem; }
      .page-header h1 { margin: 0; color: #102f63; }
      .page-header p { margin: .25rem 0 0; color: #5d6b82; }
      .hint { margin: -.35rem 0 .15rem; color: #7a4b00; font-size: .9rem; }
      .list-actions { display: flex; gap: .75rem; flex-wrap: wrap; }
      .item-actions button, .stack button, .inline-form button { border: 1px solid #cdd9ea; border-radius: .7rem; background: #fff; padding: .55rem .85rem; font-weight: 700; color: #17386f; }
      .panel-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
      .panel-card { background: #fff; border: 1px solid #aebfd3; border-radius: 1rem; padding: 1rem; box-shadow: 0 10px 24px rgba(23,56,111,.08); display: grid; gap: .9rem; }
      .card-title { text-transform: uppercase; letter-spacing: .12em; font-size: .9rem; font-weight: 800; color: #17386f; }
      .stack, .inline-form { display: grid; gap: .75rem; }
      .stack label, .inline-form label { display: grid; gap: .35rem; }
      .stack input, .inline-form input, .inline-form select { border: 1px solid #aebfd3; border-radius: .7rem; padding: .65rem .8rem; }
      .two-cols, .inline-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
      .check { grid-template-columns: auto 1fr; align-items: center; }
      .list { display: grid; gap: .65rem; }
      .list.compact { max-height: 320px; overflow: auto; }
      .list-item { display: flex; justify-content: space-between; gap: .75rem; align-items: start; padding: .75rem .8rem; border: 1px solid #dde6f3; border-radius: .85rem; }
      .list-item strong { display: block; }
      .list-item small { display: block; color: #66728a; margin-top: .15rem; }
      .item-actions { display: flex; gap: .45rem; flex-wrap: wrap; }
      .danger { color: #a22d3a !important; }
      .icon-btn { min-width: 2.3rem; padding: .45rem .55rem !important; font-size: 1rem; line-height: 1; }
      .badge { min-width: 2rem; text-align: center; padding: .3rem .55rem; border-radius: 999px; background: #eef4ff; color: #1949a2; font-weight: 800; }
      .error { color: #b52f37; margin: 0; }
      .empty { padding: 1rem; border: 1px dashed #d8dfeb; border-radius: .85rem; color: #768198; }
      .modal-overlay { position: fixed; inset: 0; background: rgba(17, 24, 39, 0.45); display: grid; place-items: center; padding: 1rem; z-index: 60; }
      .modal-card { width: min(820px, 100%); max-height: min(86vh, 860px); overflow: auto; background: #fff; border-radius: 1rem; box-shadow: 0 24px 70px rgba(0,0,0,.24); padding: 1rem; display: grid; gap: .9rem; }
      .modal-head { display: flex; align-items: center; justify-content: space-between; gap: .8rem; }
      .close-btn { border: 1px solid #dbe3f2; border-radius: .6rem; background: #fff; width: 2rem; height: 2rem; font-size: 1.2rem; line-height: 1; }
      @media (max-width: 900px) {
        .panel-grid, .two-cols, .inline-form { grid-template-columns: 1fr; }
      }
    `
  ]
})
export class MedicosComponent implements OnInit {
  medicos: Medico[] = [];
  produtos: Produto[] = [];
  estoqueMedico: MedicoEstoqueResumo[] = [];
  medicoSelecionado?: Medico;
  medicoEditId: number | null = null;
  listaModalVisivel = false;
  listaModalTipo: 'ativos' | 'inativos' = 'ativos';
  estoqueModalVisivel = false;
  medicoError = '';
  estoqueError = '';
  medicoForm: Medico = this.emptyMedico();
  estoqueForm = { produtoId: null as number | null, delta: 1, estoqueMinimo: 0 };

  constructor(
    private readonly adminService: AdminService,
    private readonly produtoService: ProdutoService,
    private readonly cdr: ChangeDetectorRef,
    private readonly destroyRef: DestroyRef
  ) {}

  ngOnInit() {
    this.adminService.medicos$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((items) => {
      this.medicos = items;
      this.cdr.markForCheck();
    });
    this.produtoService.produtos$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((items) => {
      this.produtos = items ?? [];
      this.cdr.markForCheck();
    });

    this.adminService.loadMedicos().subscribe({
      error: (error) => {
        this.medicoError = extractApiErrorMessage(error, 'Não foi possível carregar os médicos.');
        this.cdr.markForCheck();
      }
    });
    this.produtoService.loadAll().subscribe({
      error: (error) => {
        this.medicoError = extractApiErrorMessage(error, 'Não foi possível carregar os produtos.');
        this.cdr.markForCheck();
      }
    });
  }

  salvarMedico() {
    this.medicoError = '';
    if (!this.medicoForm.nome?.trim()) {
      this.medicoError = 'Informe o nome do médico.';
      return;
    }
    if (!this.medicoForm.crm?.trim()) {
      this.medicoError = 'Informe o CRM do médico.';
      return;
    }
    if (!this.medicoForm.cpf?.trim()) {
      this.medicoError = 'Informe o CPF do médico.';
      return;
    }
    if (!this.medicoForm.especialidade?.trim()) {
      this.medicoError = 'Informe a especialidade do médico.';
      return;
    }

    const payload: Medico = {
      ...this.medicoForm,
      nome: this.medicoForm.nome.trim(),
      crm: this.formatarCrm(this.medicoForm.crm),
      cpf: this.formatarCpf(this.medicoForm.cpf),
      email: this.formatarEmail(this.medicoForm.email),
      telefone: this.formatarTelefone(this.medicoForm.telefone),
      especialidade: this.medicoForm.especialidade?.trim() || ''
    };
    if (this.medicoEditId != null) {
      payload.id = this.medicoEditId;
    } else {
      delete payload.id;
    }

    this.adminService.saveMedico(payload).subscribe({
      next: (saved) => {
        this.medicoEditId = null;
        this.medicoForm = this.emptyMedico();
        this.medicoError = '';
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.medicoError = extractApiErrorMessage(error, 'Não foi possível salvar o médico.');
        this.cdr.markForCheck();
      }
    });
  }

  editarMedico(medico: Medico) {
    this.medicoEditId = medico.id ?? null;
    this.medicoForm = {
      ...medico,
      crm: this.formatarCrm(medico.crm),
      cpf: this.formatarCpf(medico.cpf),
      email: this.formatarEmail(medico.email),
      telefone: this.formatarTelefone(medico.telefone)
    };
  }

  removerMedico(medico: Medico) {
    if (!medico.id) {
      return;
    }
    this.adminService.deleteMedico(medico.id).subscribe({
      error: (error) => {
        this.medicoError = extractApiErrorMessage(error, 'Não foi possível desativar o médico.');
        this.cdr.markForCheck();
      }
    });
  }

  reativarMedico(medico: Medico) {
    if (!medico.id) {
      return;
    }
    this.adminService.saveMedico({ ...medico, ativo: true }).subscribe({
      error: (error) => {
        this.medicoError = extractApiErrorMessage(error, 'Não foi possível reativar o médico.');
        this.cdr.markForCheck();
      }
    });
  }

  excluirDefinitivamenteMedico(medico: Medico) {
    if (!medico.id) {
      return;
    }
    const confirmou = window.confirm(
      'Esta ação excluirá definitivamente o médico e todo o histórico vinculado. Deseja continuar?'
    );
    if (!confirmou) {
      return;
    }
    this.adminService.hardDeleteMedico(medico.id).subscribe({
      error: (error) => {
        this.medicoError = extractApiErrorMessage(error, 'Não foi possível excluir o médico definitivamente.');
        this.cdr.markForCheck();
      }
    });
  }

  abrirListaMedicosModal(tipo: 'ativos' | 'inativos') {
    this.listaModalTipo = tipo;
    this.listaModalVisivel = true;
  }

  fecharListaMedicosModal() {
    this.listaModalVisivel = false;
  }

  abrirEstoqueModal(medico: Medico) {
    if (!medico.id) {
      return;
    }
    if (!medico.estoquePrivado) {
      this.medicoError = 'Ative "Estoque privado" para liberar o controle individual deste médico.';
      this.cdr.markForCheck();
      return;
    }

    this.estoqueError = '';
    this.medicoError = '';
    this.medicoSelecionado = medico;
    this.estoqueModalVisivel = true;
    this.estoqueForm = { produtoId: null, delta: 1, estoqueMinimo: 0 };
    this.estoqueMedico = [];
    this.cdr.markForCheck();
    this.adminService.loadMedicoEstoque(medico.id).subscribe({
      next: (items) => {
        this.estoqueMedico = items ?? [];
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.estoqueError = extractApiErrorMessage(error, 'Não foi possível carregar o estoque do médico.');
        this.cdr.markForCheck();
      }
    });
  }

  fecharEstoqueModal() {
    this.estoqueModalVisivel = false;
    this.estoqueError = '';
    this.estoqueForm = { produtoId: null, delta: 1, estoqueMinimo: 0 };
  }

  ajustarEstoqueMedico() {
    if (!this.medicoSelecionado?.id || !this.estoqueForm.produtoId) {
      this.estoqueError = 'Selecione um produto.';
      return;
    }
    if (!Number.isSafeInteger(this.estoqueForm.delta) || this.estoqueForm.delta === 0 ||
        !Number.isSafeInteger(this.estoqueForm.estoqueMinimo) || this.estoqueForm.estoqueMinimo < 0) {
      this.estoqueError = 'Informe uma movimentação inteira diferente de zero e um estoque mínimo não negativo.';
      return;
    }

    this.adminService.ajustarMedicoEstoque(this.medicoSelecionado.id, {
      produtoId: this.estoqueForm.produtoId,
      delta: this.estoqueForm.delta,
      estoqueMinimo: this.estoqueForm.estoqueMinimo
    }).subscribe({
      next: () => this.abrirEstoqueModal(this.medicoSelecionado as Medico),
      error: (error) => {
        this.estoqueError = extractApiErrorMessage(error, 'Não foi possível ajustar o estoque do médico.');
        this.cdr.markForCheck();
      }
    });
  }

  private emptyMedico(): Medico {
    return { nome: '', cpf: '', crm: '', email: '', telefone: '', especialidade: '', estoquePrivado: false, ativo: true };
  }

  formatarCpf(valor?: string): string {
    const digitos = (valor ?? '').replace(/\D+/g, '').slice(0, 11);
    if (digitos.length <= 3) {
      return digitos;
    }
    if (digitos.length <= 6) {
      return `${digitos.slice(0, 3)}.${digitos.slice(3)}`;
    }
    if (digitos.length <= 9) {
      return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6)}`;
    }
    return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
  }

  formatarTelefone(valor?: string): string {
    const digitos = (valor ?? '').replace(/\D+/g, '').slice(0, 11);
    if (digitos.length <= 2) {
      return digitos;
    }
    if (digitos.length <= 6) {
      return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
    }
    if (digitos.length <= 10) {
      return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
    }
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
  }

  formatarCrm(valor?: string): string {
    return (valor ?? '')
      .toUpperCase()
      .replace(/[^A-Z0-9/\-.]/g, '')
      .slice(0, 30);
  }

  formatarEmail(valor?: string): string {
    return (valor ?? '').trim().toLowerCase().slice(0, 254);
  }

  get tituloListaModal(): string {
    return this.listaModalTipo === 'ativos' ? 'Médicos ativos' : 'Médicos inativos';
  }

  get medicosAtivos(): Medico[] {
    return this.medicos.filter((medico) => medico.ativo !== false);
  }

  get medicosInativos(): Medico[] {
    return this.medicos.filter((medico) => medico.ativo === false);
  }

  get medicosListaModal(): Medico[] {
    return this.listaModalTipo === 'ativos' ? this.medicosAtivos : this.medicosInativos;
  }

}
