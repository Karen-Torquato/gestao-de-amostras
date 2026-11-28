import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Subject, takeUntil } from 'rxjs';
import { EstoqueService } from '../../services/estoque.service';
import { MovimentoEstoque } from '../../models/estoque';
import { extractApiErrorMessage } from '../../shared/api-error';
import { ModalService } from '../../services/modal.service';
import { ProdutoService } from '../../services/produto.service';
import { Produto } from '../../models/produto';

@Component({
  selector: 'app-estoque',
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page-shell">
      <header class="page-header">
        <h1>Controle de Estoque</h1>
      </header>

      <article class="stock-overview" aria-label="Estoque disponível">
        <div class="stock-icon">◫</div>
        <div>
          <strong>{{ totalKits }}</strong>
          <span>Kits disponíveis</span>
        </div>
      </article>

      @if (totalKits < 5) {
        <p class="stock-alert">Alerta: estoque baixo. Abastecer com urgência.</p>
      }

      <div class="content-grid">
        <article class="movement-card">
          <div class="card-title">Movimentar estoque</div>

          <form #movementForm="ngForm" class="movement-form" (ngSubmit)="submitMovement(movementForm)">
            <div class="segment-row">
              <button
                type="button"
                class="segment-button"
                [class.active]="movement.tipo === 'ENTRADA'"
                (click)="setMovementType('ENTRADA')"
              >
                + Entrada
              </button>
              <button
                type="button"
                class="segment-button"
                [class.active]="movement.tipo === 'SAIDA'"
                (click)="setMovementType('SAIDA')"
              >
                − Saída
              </button>
            </div>

            <label>
              <span>Produto *</span>
              <select [(ngModel)]="produtoId" name="produtoId" required>
                <option [ngValue]="null">Selecione um produto</option>
                @for (produto of produtos; track produto.id) {
                  <option [ngValue]="produto.id">{{ produto.nome }} ({{ produto.estoqueAtual }} un.)</option>
                }
              </select>
            </label>

            <label>
              <span>Quantidade *</span>
              <input type="number" [(ngModel)]="movement.quantidade" name="quantidade" min="1" required />
            </label>

            <label>
              <span>Motivo *</span>
              <input type="text" [(ngModel)]="movement.motivo" name="motivo" required placeholder="Ex: Pedido #002, Paciente João..." />
            </label>

            @if (movementForm.submitted && !movement.motivo.trim()) {
              <p class="field-error">Informe o motivo para continuar.</p>
            }

            <button class="primary" type="submit" [disabled]="saving">{{ saving ? 'Salvando...' : 'Confirmar' }}</button>

            @if (movementError) {
              <p class="form-error">{{ movementError }}</p>
            }
          </form>
        </article>

        <article class="history-card">
          <div class="card-title">Histórico</div>

          <div class="history-list">
            @for (item of historico; track item.id ?? $index) {
              <div class="history-item">
                <div class="history-copy">
                  <strong>{{ item.motivo }}</strong>
                  <small>{{ item.produtoNome }}</small>
                  <small>{{ formatDate(item.data) }}</small>
                </div>
                <span class="history-amount" [class.outgoing]="item.tipo === 'SAIDA'">
                  {{ item.tipo === 'ENTRADA' ? '+' : '-' }}{{ item.quantidade }}
                </span>
              </div>
            }

            @if (historico.length === 0) {
              <div class="empty-state">Nenhuma movimentação registrada.</div>
            }
          </div>
        </article>
      </div>
    </section>
  `,
  styles: [
    `
      .page-shell {
        max-width: 1020px;
        margin: 0 auto;
        padding: 0.75rem 0.2rem 1.6rem;
      }

      .page-header {
        margin-bottom: 1.4rem;
      }

      .page-header h1 {
        margin: 0;
        font-size: clamp(1.75rem, 2.5vw, 2.15rem);
        color: #102f63;
        font-weight: 800;
        letter-spacing: -0.02em;
      }

      .stock-overview,
      .movement-card,
      .history-card {
        background: rgba(255, 255, 255, 0.95);
        border: 1px solid #aebfd3;
        border-radius: 1rem;
        box-shadow: 0 10px 24px rgba(23, 56, 111, 0.08);
      }

      .stock-overview {
        width: min(210px, 100%);
        display: flex;
        align-items: center;
        gap: 1rem;
        padding: 1.15rem 1.25rem;
        margin-bottom: 1.2rem;
      }

      .stock-icon {
        width: 2.9rem;
        height: 2.9rem;
        border-radius: 1rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: #c17b1d;
        background: linear-gradient(135deg, #f9d59f, #fff0d1);
        box-shadow: inset 0 0 0 1px rgba(193, 123, 29, 0.18);
      }

      .stock-overview strong {
        display: block;
        font-size: 3rem;
        line-height: 1;
        color: #0f4ea8;
      }

      .stock-overview span {
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #304d73;
        font-size: 0.88rem;
      }

      .stock-alert {
        margin: 0 0 1rem;
        padding: 0.7rem 0.9rem;
        border-radius: 0.7rem;
        border: 1px solid #f1b6b6;
        background: #ffe8e8;
        color: #ad2d2d;
        font-size: 0.9rem;
        font-weight: 700;
      }

      .content-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(280px, 0.95fr);
        gap: 1rem;
      }

      .movement-card,
      .history-card {
        padding: 1.1rem;
      }

      .card-title {
        margin-bottom: 1.1rem;
        text-transform: uppercase;
        letter-spacing: 0.14em;
        font-size: 0.92rem;
        font-weight: 800;
        color: #17386f;
        text-shadow: 0 0 0.01px currentColor;
      }

      .movement-form {
        display: grid;
        gap: 0.95rem;
      }

      .segment-row {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.75rem;
      }

      .segment-button {
        border: 2px solid #8fa7c0;
        border-radius: 0.72rem;
        background: #fff;
        color: #344156;
        font-weight: 700;
        padding: 0.95rem 1rem;
      }

      .segment-button.active {
        border-color: #194ea7;
        color: #194ea7;
        box-shadow: inset 0 0 0 1px rgba(25, 78, 167, 0.16);
      }

      label {
        display: grid;
        gap: 0.45rem;
      }

      label span {
        font-size: 0.92rem;
        font-weight: 700;
        color: #102f63;
      }

      input {
        width: 100%;
        border: 1px solid #aebfd3;
        border-radius: 0.72rem;
        background: #fff;
        padding: 0.82rem 0.95rem;
      }

      input:focus {
        outline: none;
        border-color: #3f76d8;
        box-shadow: 0 0 0 3px rgba(63, 118, 216, 0.12);
      }

      .primary {
        border: none;
        border-radius: 0.72rem;
        padding: 0.88rem 1rem;
        background: #0c4fb0;
        color: white;
        font-weight: 700;
      }

      .primary[disabled] {
        opacity: 0.7;
        cursor: not-allowed;
      }

      .field-error,
      .form-error,
      .empty-state,
      .history-copy small {
        margin: 0;
        font-size: 0.88rem;
      }

      .field-error,
      .form-error {
        color: #bb2c36;
      }

      .history-list {
        display: grid;
        gap: 0.85rem;
        max-height: 440px;
        overflow: auto;
        padding-right: 0.2rem;
      }

      .history-item {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 0.75rem;
        padding: 0.8rem 0;
        border-bottom: 1px solid #eef2f7;
      }

      .history-copy {
        display: grid;
        gap: 0.25rem;
      }

      .history-copy strong {
        color: #1d2638;
      }

      .history-copy small {
        color: #7a8398;
      }

      .history-amount {
        min-width: 2.4rem;
        text-align: right;
        color: #1f7a38;
        font-weight: 700;
      }

      .history-amount.outgoing {
        color: #bb2c36;
      }

      .empty-state {
        padding: 1rem;
        border-radius: 0.85rem;
        border: 1px dashed #d8dfeb;
        color: #738099;
        background: #fbfcfe;
      }

      @media (max-width: 900px) {
        .content-grid {
          grid-template-columns: 1fr;
        }

        .stock-overview {
          width: 100%;
        }
      }
    `
  ]
})
export class EstoqueComponent implements OnInit, OnDestroy {
  totalKits = 0;
  historico: MovimentoEstoque[] = [];
  movement: MovimentoEstoque = { tipo: 'ENTRADA', quantidade: 1, motivo: '' };
  produtoId: number | null = null;
  produtos: Produto[] = [];
  movementError = '';
  saving = false;
  private readonly destroyed = new Subject<void>();

  constructor(
    private readonly estoqueService: EstoqueService,
    private readonly cdr: ChangeDetectorRef,
    private readonly modalService: ModalService,
    private readonly produtoService: ProdutoService
  ) {}

  ngOnInit() {
    this.produtoService.produtos$.pipe(takeUntil(this.destroyed)).subscribe((items) => {
      this.produtos = items;
      this.cdr.markForCheck();
    });
    this.produtoService.loadAll().subscribe({
      error: (error) => {
        this.movementError = extractApiErrorMessage(error, 'Não foi possível carregar os produtos.');
        this.cdr.markForCheck();
      }
    });
    this.estoqueService.totalKits$
      .pipe(takeUntil(this.destroyed))
      .subscribe((value) => {
        this.totalKits = value;
        this.cdr.markForCheck();
      });

    this.estoqueService.historico$
      .pipe(takeUntil(this.destroyed))
      .subscribe((items) => {
        this.historico = [...(items ?? [])].sort((a, b) => {
          const da = new Date(a.data ?? '').getTime();
          const db = new Date(b.data ?? '').getTime();
          return db - da;
        });
        this.cdr.markForCheck();
      });

    this.estoqueService.loadEstoque().subscribe({
      error: (error) => {
        this.movementError = extractApiErrorMessage(error, 'Não foi possível carregar o estoque.');
        this.cdr.markForCheck();
      }
    });
  }

  ngOnDestroy() {
    this.destroyed.next();
    this.destroyed.complete();
  }

  setMovementType(tipo: 'ENTRADA' | 'SAIDA') {
    this.movement.tipo = tipo;
  }

  async submitMovement(form: NgForm) {
    if (this.saving) {
      return;
    }

    this.movementError = '';
    if (!this.produtoId || !Number.isSafeInteger(this.movement.quantidade) || this.movement.quantidade < 1 || !this.movement.motivo.trim()) {
      this.movementError = 'Preencha os campos obrigatórios para continuar.';
      this.cdr.markForCheck();
      return;
    }

    if (this.movement.tipo === 'SAIDA') {
      const confirmed = await this.modalService.confirm(
        `Deseja realmente retirar do estoque a quantidade ${this.movement.quantidade}?`
      );
      if (!confirmed) {
        return;
      }
    }

    this.saving = true;
    const payload = {
      produtoId: this.produtoId,
      tipo: this.movement.tipo,
      quantidade: this.movement.quantidade,
      motivo: this.movement.motivo.trim()
    };

    this.estoqueService.movimentar(payload).subscribe({
      next: (snapshot) => {
        this.saving = false;
        this.totalKits = snapshot.totalKits;
        this.historico = [...(snapshot.historico ?? [])].sort((a, b) => {
          const da = new Date(a.data ?? '').getTime();
          const db = new Date(b.data ?? '').getTime();
          return db - da;
        });
        this.movement = { tipo: 'ENTRADA', quantidade: 1, motivo: '' };
        this.produtoId = null;
        form.resetForm({ produtoId: null, tipo: 'ENTRADA', quantidade: 1, motivo: '' });
        this.produtoService.loadAll().subscribe({
          error: (error) => {
            this.movementError = extractApiErrorMessage(error, 'Movimentação salva, mas não foi possível atualizar os produtos.');
            this.cdr.markForCheck();
          }
        });
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.saving = false;
        this.movementError = extractApiErrorMessage(error, 'Não foi possível registrar a movimentação.');
        this.cdr.markForCheck();
      }
    });
  }

  formatDate(value?: string) {
    if (!value) {
      return '-';
    }
    return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }
}
