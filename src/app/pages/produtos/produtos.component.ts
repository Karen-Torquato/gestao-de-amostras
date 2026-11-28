import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Produto, ProdutoAuditoria, ProdutoInput } from '../../models/produto';
import { ProdutoService } from '../../services/produto.service';
import { extractApiErrorMessage } from '../../shared/api-error';

@Component({
  selector: 'app-produtos',
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page-shell">
      <header class="page-header">
        <h1>Produtos</h1>
      </header>

      <div class="content-grid">
        @if (canManageProducts) {
        <article class="form-card">
          <div class="card-title">{{ editingId != null ? 'Editar produto' : 'Cadastrar produto' }}</div>

          <form (ngSubmit)="submit()" class="produto-form">
            <label>
              <span>Nome do produto *</span>
              <input name="nome" [(ngModel)]="model.nome" placeholder="Ex: Kit Sabonete" />
            </label>

            <div class="fields-row">
              <label>
                <span>Código do produto *</span>
                <input name="codigoProduto" [(ngModel)]="model.codigoProduto" placeholder="Ex: 05" />
              </label>

              <label>
                <span>Código de série *</span>
                <input name="codigoSerie" [(ngModel)]="model.codigoSerie" placeholder="Ex: 001" />
              </label>
            </div>

            <div class="fields-row">
              <label>
                <span>{{ editingId != null ? 'Estoque atual' : 'Estoque inicial *' }}</span>
                <input name="estoqueAtual" type="number" min="0" [(ngModel)]="model.estoqueAtual" [disabled]="editingId != null" />
              </label>

              <label>
                <span>Estoque mínimo para alerta *</span>
                <input name="estoqueMinimo" type="number" min="0" [(ngModel)]="model.estoqueMinimo" />
              </label>
            </div>

            <button type="submit" [disabled]="saving">{{ saving ? 'Salvando...' : editingId != null ? 'Atualizar produto' : 'Cadastrar produto' }}</button>
            @if (editingId != null) {
              <button type="button" (click)="cancelEdit()">Cancelar edição</button>
            }

            @if (errorMessage) {
              <p class="form-error">{{ errorMessage }}</p>
            }
            @if (successMessage) {
              <p class="form-success">{{ successMessage }}</p>
            }
          </form>
        </article>
        }

        <article class="list-card">
          <div class="card-head">
            <div class="card-title">Produtos cadastrados</div>
            <button type="button" class="open-list-button" (click)="openProdutosModal()" [disabled]="produtos.length === 0">Ver lista</button>
          </div>

          <div class="produto-preview">
            @if (produtos.length > 0) {
              <p>{{ produtos.length }} produto(s) cadastrado(s). Clique em <strong>Ver lista</strong> para abrir no modal.</p>
            } @else {
              <div class="empty-state">Nenhum produto cadastrado ainda.</div>
            }
          </div>
        </article>
      </div>

      @if (produtosModalVisible) {
        <div class="list-overlay" (click)="closeProdutosModal()">
          <section class="list-modal" role="dialog" aria-modal="true" aria-label="Lista de produtos cadastrados" (click)="$event.stopPropagation()">
            <div class="list-modal-head">
              <h2>Produtos cadastrados</h2>
              <button type="button" class="icon-close" (click)="closeProdutosModal()">×</button>
            </div>

            <div class="produto-list">
              @for (produto of produtos; track produto.id) {
                <div class="produto-item">
                  <div class="produto-copy">
                    <strong>{{ produto.nome }}</strong>
                    <small>Código: {{ produto.codigoProduto }} - Série: {{ produto.codigoSerie }}</small>
                    <small>Alerta em: {{ produto.estoqueMinimo ?? 5 }} un. · Vendidos até agora: {{ produto.ultimaSequencia || 0 }}</small>
                    <button type="button" class="audit-toggle" (click)="toggleAuditoria(produto)">
                      {{ isAuditoriaAberta(produto) ? 'Ocultar auditoria' : 'Ver histórico' }}
                    </button>
                    <button type="button" class="audit-toggle" (click)="editProduto(produto)">Editar</button>
                  </div>

                  <div class="produto-stock">
                    <span [class.low-stock]="produto.estoqueAtual <= (produto.estoqueMinimo ?? 5)">{{ produto.estoqueAtual }} un.</span>
                    <div class="stock-actions">
                      <button type="button" (click)="ajustarEstoque(produto, -1)">−</button>
                      <button type="button" (click)="ajustarEstoque(produto, 1)">+</button>
                    </div>
                  </div>
                </div>

                @if (isAuditoriaAberta(produto)) {
                  <div class="audit-panel">
                    @if (isLoadingAuditoria(produto)) {
                      <small>Carregando auditoria...</small>
                    } @else {
                      @for (mov of getAuditoria(produto); track mov.id ?? $index) {
                        <div class="audit-item">
                          <div>
                            <strong>{{ mov.tipo === 'ENTRADA' ? '+' : '-' }}{{ mov.quantidade }} un.</strong>
                            <small>{{ mov.motivo || 'Sem motivo' }}</small>
                            <small>Saldo: {{ mov.saldoAnterior ?? '-' }} → {{ mov.saldoPosterior ?? '-' }}</small>
                          </div>
                          <div class="audit-meta">
                            <small>{{ mov.usuario || 'sistema' }}</small>
                            <small>{{ formatDateTime(mov.registradoEm) }}</small>
                          </div>
                        </div>
                      }
                      @if (getAuditoria(produto).length === 0) {
                        <small>Sem auditoria para este produto.</small>
                      }
                    }
                  </div>
                }
              }
            </div>
            @if (errorMessage) {
              <p class="form-error">{{ errorMessage }}</p>
            }
          </section>
        </div>
      }
    </section>
  `,
  styles: [
    `
      .page-shell { max-width: 1020px; margin: 0 auto; padding: 0.75rem 0.2rem 1.6rem; }
      .page-header h1 { margin: 0 0 1rem; font-size: clamp(1.75rem, 2.5vw, 2.15rem); color: #102f63; font-weight: 800; letter-spacing: -0.02em; }
      .content-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 1fr); gap: 1rem; align-items: start; }
      .form-card, .list-card { background: white; border: 1px solid #aebfd3; border-radius: 1rem; padding: 1.05rem; box-shadow: 0 10px 24px rgba(23, 56, 111, 0.08); }
      .card-head { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; }
      .card-title { margin-bottom: 1rem; text-transform: uppercase; letter-spacing: 0.12em; font-size: 0.92rem; font-weight: 800; color: #17386f; }
      .list-card { height: fit-content; }
      .open-list-button { width: fit-content; border: 1px solid #d7e4fb; border-radius: 0.72rem; background: #f7fbff; color: #103f8d; padding: 0.46rem 0.8rem; font-weight: 700; }
      .open-list-button[disabled] { opacity: 0.7; cursor: not-allowed; }
      .produto-form { display: grid; gap: 0.9rem; }
      .produto-form label { display: grid; gap: 0.4rem; }
      .produto-form label span { font-size: 0.92rem; font-weight: 700; color: #102f63; }
      .produto-form input { border: 1px solid #aebfd3; border-radius: 0.72rem; padding: 0.64rem 0.78rem; color: #172f57; }
      .produto-form input:focus { outline: none; border-color: #1f4ca7; box-shadow: 0 0 0 3px rgba(31, 76, 167, 0.14); }
      .fields-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.9rem; }
      .produto-form button { border: none; border-radius: 0.72rem; padding: 0.68rem; background: #0b4ba8; color: white; font-weight: 700; }
      .form-error { color: #b52f37; margin: 0; }
      .form-success { color: #1d7d3d; margin: 0; }
      .produto-preview { margin-top: 0.35rem; }
      .produto-preview p { margin: 0; color: #47546b; }
      .produto-list { display: grid; gap: 0.75rem; max-height: 480px; overflow: auto; }
      .produto-item { display: flex; justify-content: space-between; align-items: center; gap: 0.8rem; padding: 0.85rem; border: 1px solid #b4c5d8; border-radius: 0.85rem; }
      .produto-copy { display: grid; gap: 0.2rem; }
      .audit-toggle { width: fit-content; border: 1px solid #c9d8f0; border-radius: 0.5rem; background: #f7fbff; color: #153f84; padding: 0.35rem 0.55rem; font-size: 0.8rem; font-weight: 700; margin-top: 0.3rem; }
      .produto-stock { display: flex; align-items: center; gap: 0.6rem; }
      .low-stock { color: #ad2d2d; font-weight: 700; }
      .stock-actions { display: flex; gap: 0.4rem; }
      .stock-actions button { width: 1.9rem; height: 1.9rem; border-radius: 0.5rem; border: 1px solid #9eb3ca; background: white; font-weight: 700; color: #17386f; }
      .audit-panel { margin: -0.2rem 0 0.5rem; border: 1px dashed #c9d8f0; border-radius: 0.7rem; padding: 0.65rem; display: grid; gap: 0.5rem; background: #fbfdff; }
      .audit-item { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.8rem; padding: 0.45rem 0; border-bottom: 1px solid #e8eef8; }
      .audit-item:last-child { border-bottom: none; }
      .audit-item small { display: block; color: #66728a; margin-top: 0.12rem; }
      .audit-meta { text-align: right; min-width: 9rem; }
      .empty-state { padding: 1rem; border: 1px dashed #d8dfeb; border-radius: 0.85rem; color: #768198; }
      .list-overlay { position: fixed; inset: 0; background: rgba(17, 24, 39, 0.45); display: grid; place-items: center; padding: 1rem; z-index: 60; }
      .list-modal { width: min(880px, 100%); max-height: min(86vh, 860px); overflow: hidden; background: #fff; border-radius: 1rem; box-shadow: 0 24px 70px rgba(0, 0, 0, 0.24); padding: 1.2rem; display: grid; gap: 1rem; }
      .list-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
      .list-modal-head h2 { margin: 0; font-size: 1.2rem; }
      .icon-close { border: 1px solid #dbe3f2; border-radius: 0.6rem; background: #fff; width: 2rem; height: 2rem; font-size: 1.2rem; line-height: 1; }
    `
  ]
})
export class ProdutosComponent implements OnInit {
  produtos: Produto[] = [];
  produtosModalVisible = false;
  model: ProdutoInput = this.createEmptyModel();
  saving = false;
  errorMessage = '';
  successMessage = '';
  editingId: number | null = null;
  private readonly auditoriaByProdutoId = new Map<number, ProdutoAuditoria[]>();
  private readonly auditoriaLoadingByProdutoId = new Set<number>();
  private readonly auditoriaAbertas = new Set<number>();

  constructor(
    private readonly produtoService: ProdutoService,
    private readonly cdr: ChangeDetectorRef,
    private readonly destroyRef: DestroyRef
  ) {}

  get canManageProducts(): boolean {
    return true;
  }

  ngOnInit() {
    this.produtoService.produtos$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((items) => {
      this.produtos = items;
      this.cdr.markForCheck();
    });
    this.produtoService.loadAll().subscribe({
      error: (error) => {
        this.errorMessage = extractApiErrorMessage(error, 'Não foi possível carregar os produtos.');
        this.cdr.markForCheck();
      }
    });
  }

  submit() {
    this.errorMessage = '';
    this.successMessage = '';

    if (!this.model.nome?.trim() || !this.model.codigoProduto?.trim() || !this.model.codigoSerie?.trim()) {
      this.errorMessage = 'Preencha nome, código do produto e código de série.';
      return;
    }
    if (!Number.isSafeInteger(this.model.estoqueAtual) || this.model.estoqueAtual < 0 ||
        !Number.isSafeInteger(this.model.estoqueMinimo) || (this.model.estoqueMinimo ?? -1) < 0) {
      this.errorMessage = 'Informe valores inteiros não negativos para estoque e estoque mínimo.';
      return;
    }

    this.saving = true;
    const editing = this.editingId != null;
    const operation = this.editingId != null
      ? this.produtoService.update(this.editingId, {
          nome: this.model.nome,
          codigoProduto: this.model.codigoProduto,
          codigoSerie: this.model.codigoSerie,
          estoqueMinimo: this.model.estoqueMinimo
        })
      : this.produtoService.create(this.model);
    operation.subscribe({
      next: () => {
        this.saving = false;
        this.successMessage = editing ? 'Produto atualizado com sucesso.' : 'Produto cadastrado com sucesso.';
        this.model = this.createEmptyModel();
        this.editingId = null;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.saving = false;
        this.errorMessage = extractApiErrorMessage(error, 'Não foi possível cadastrar o produto.');
        this.cdr.markForCheck();
      }
    });
  }

  editProduto(produto: Produto) {
    if (produto.id == null) return;
    this.editingId = produto.id;
    this.model = { nome: produto.nome, codigoProduto: produto.codigoProduto, codigoSerie: produto.codigoSerie, estoqueAtual: produto.estoqueAtual, estoqueMinimo: produto.estoqueMinimo ?? 5 };
    this.errorMessage = '';
    this.successMessage = '';
    this.closeProdutosModal();
  }

  cancelEdit() {
    this.editingId = null;
    this.model = this.createEmptyModel();
    this.errorMessage = '';
  }

  ajustarEstoque(produto: Produto, delta: number) {
    if (!this.canManageProducts || !produto.id) {
      return;
    }
    this.produtoService.ajustarEstoque(produto.id, delta).subscribe({
      next: () => {
        this.auditoriaByProdutoId.delete(produto.id as number);
        if (this.auditoriaAbertas.has(produto.id as number)) {
          this.carregarAuditoria(produto.id as number, true);
          return;
        }
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.errorMessage = extractApiErrorMessage(error, 'Não foi possível ajustar o estoque.');
        this.cdr.markForCheck();
      }
    });
  }

  openProdutosModal() {
    if (this.produtos.length === 0) {
      return;
    }
    this.produtosModalVisible = true;
  }

  closeProdutosModal() {
    this.produtosModalVisible = false;
  }

  toggleAuditoria(produto: Produto) {
    if (!produto.id) {
      return;
    }

    if (this.auditoriaAbertas.has(produto.id)) {
      this.auditoriaAbertas.delete(produto.id);
      this.cdr.markForCheck();
      return;
    }

    this.auditoriaAbertas.add(produto.id);
    this.carregarAuditoria(produto.id, false);
  }

  isAuditoriaAberta(produto: Produto): boolean {
    return !!produto.id && this.auditoriaAbertas.has(produto.id);
  }

  isLoadingAuditoria(produto: Produto): boolean {
    return !!produto.id && this.auditoriaLoadingByProdutoId.has(produto.id);
  }

  getAuditoria(produto: Produto): ProdutoAuditoria[] {
    if (!produto.id) {
      return [];
    }
    return this.auditoriaByProdutoId.get(produto.id) ?? [];
  }

  formatDateTime(value?: string): string {
    if (!value) {
      return '-';
    }
    return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  private createEmptyModel(): ProdutoInput {
    return { nome: '', codigoProduto: '', codigoSerie: '', estoqueAtual: 0, estoqueMinimo: 5 };
  }

  private carregarAuditoria(produtoId: number, force: boolean) {
    if (!force && this.auditoriaByProdutoId.has(produtoId)) {
      this.cdr.markForCheck();
      return;
    }

    this.auditoriaLoadingByProdutoId.add(produtoId);
    this.produtoService.listarAuditoria(produtoId).subscribe({
      next: (items) => {
        this.auditoriaByProdutoId.set(produtoId, items ?? []);
        this.auditoriaLoadingByProdutoId.delete(produtoId);
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.auditoriaLoadingByProdutoId.delete(produtoId);
        this.errorMessage = extractApiErrorMessage(error, 'Não foi possível carregar a auditoria do produto.');
        this.cdr.markForCheck();
      }
    });
  }
}
