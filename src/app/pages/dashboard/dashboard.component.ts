import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NovoPaciente, NovoPacienteStatus } from '../../models/novo-paciente';
import { Produto } from '../../models/produto';
import { NovoPacienteService } from '../../services/novo-paciente.service';
import { ProdutoService } from '../../services/produto.service';
import { formatPhone, normalizeRastreio, onlyDigits } from '../../shared/formatters';
import {
  buildPatientTimeline,
  countPatientsByWorkflow,
  getPatientPrimaryDate,
  getPatientSearchValue,
  getPatientStatusMeta,
  getPatientWorkflowKey,
  isDraftPatient,
  PatientBadgeTone,
  PatientWorkflowKey,
  PatientTimelineItem
} from '../../shared/patient-workflow';
import { extractApiErrorMessage } from '../../shared/api-error';
import { getProdutosEmEstoqueBaixo, sumProdutosEmEstoque } from '../../shared/estoque-helpers';

const dashboardWorkflowOrder: PatientWorkflowKey[] = [
  'stock-left',
  'delivered',
  'collection-in-progress',
  'collection-done',
  'in-hand-br',
  'sent-luminara',
  'result-ready'
];

interface DrawerPatientForm {
  nome: string;
  telefone?: string;
  quantidadeKits?: number;
  codigoRastreio?: string;
  observacoes?: string;
  kitEntregueHoje?: 'sim' | 'nao' | '';
  atrasado?: 'sim' | 'nao' | '';
  dataSaidaEstoque?: string;
  dataEntrega?: string;
  dataPrevisao?: string;
  dataColetaProcesso?: string;
  dataColetaRealizada?: string;
  dataEmMaoBrasil?: string;
  dataEnviadoLuminara?: string;
  dataResultadoPronto?: string;
  statusResultado?: NovoPacienteStatus;
}

interface WorkflowCard {
  key: string;
  label: string;
  value: number;
  tone: PatientBadgeTone | 'stock';
  icon: string;
  filterKey?: PatientWorkflowKey;
}

@Component({
  selector: 'app-dashboard',
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page-shell">
      <header class="page-header">
        <h1>Dashboard</h1>
      </header>

      @if (loadError) {
        <p role="alert">{{ loadError }}</p>
      }

      <div class="cards-row">
        @for (card of workflowCards; track card.key) {
          <button
            type="button"
            [class]="getCardClass(card)"
            [attr.aria-pressed]="card.filterKey ? (isCardSelected(card) ? 'true' : 'false') : null"
            [attr.aria-label]="card.filterKey ? 'Filtrar por ' + card.label : card.label"
            (click)="toggleWorkflowCard(card)"
          >
            <span class="metric-icon">{{ card.icon }}</span>
            <div>
              <strong>{{ card.value }}</strong>
              <span>{{ card.label }}</span>
            </div>
          </button>
        }
      </div>

      @if (lowStockProducts.length > 0) {
        <section class="product-stock-card" aria-label="Estoque em alerta">
          <div class="product-stock-header">
            <div>
              <h2 class="alert-heading">Estoque em alerta</h2>
              <span>{{ lowStockProducts.length }} produto(s) no limite de alerta</span>
            </div>
            <button type="button" class="open-list-button" (click)="openStockProductsModal()">Ver lista</button>
          </div>

          <div class="stock-summary">
            <p>{{ lowStockProducts.length }} produto(s) em alerta. Clique em <strong>Ver lista</strong> para abrir no modal.</p>
          </div>
        </section>
      }

      <div class="dashboard-grid">
        <section class="table-panel">
          <div class="panel-header">
            <h2>Últimas Entregas</h2>
            <label class="search-box">
              <span>⌕</span>
              <input name="search" [(ngModel)]="searchTerm" placeholder="Buscar por nome ou código..." />
            </label>
          </div>

          <div class="table-shell">
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Paciente</th>
                  <th>Etapa Atual</th>
                  <th>Cadastrado em</th>
                  <th>Atualizado em</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (patient of filteredPatients; track patient.id ?? patient.codigoIdentificacao ?? patient.nome) {
                  <tr (click)="openDrawer(patient)">
                    <td>{{ patient.codigoIdentificacao || '—' }}</td>
                    <td>{{ patient.nome }}</td>
                    <td>
                      <span class="status-badge" [class]="'status-badge tone-' + getStatusMeta(patient).tone">{{ getStatusMeta(patient).label }}</span>
                    </td>
                    <td>{{ formatDateTime(getPatientCreatedDate(patient)) }}</td>
                    <td>{{ formatDateTime(getPatientUpdatedDate(patient)) }}</td>
                    <td class="cell-arrow">›</td>
                  </tr>
                }

                @if (filteredPatients.length === 0) {
                  <tr>
                    <td colspan="6" class="empty-cell">Nenhum paciente encontrado.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        <aside class="history-panel">
          <div class="panel-header compact">
            <h2>Histórico de Concluídos</h2>
            <strong>{{ completedHistoryAll.length }}</strong>
          </div>

          <div class="history-summary">
            @if (completedHistoryAll.length > 0) {
              <p>{{ completedHistoryAll.length }} paciente(s) concluído(s). Clique em <strong>Ver mais</strong> para abrir a lista.</p>
              <button type="button" class="open-list-button" (click)="openCompletedHistoryModal()">Ver mais</button>
            } @else {
              <div class="empty-state">Ainda não há pacientes concluídos.</div>
            }
          </div>
        </aside>
      </div>
    </section>

    @if (stockProductsModalVisible) {
      <div class="list-overlay" (click)="closeStockProductsModal()">
        <section class="list-dialog" role="dialog" aria-modal="true" aria-label="Estoque por produto" (click)="$event.stopPropagation()">
          <div class="list-dialog-head">
            <h2>Estoque por produto</h2>
            <button type="button" class="icon-close" aria-label="Fechar estoque por produto" (click)="closeStockProductsModal()">×</button>
          </div>

          <div class="product-stock-list modal-scroll">
            @for (product of lowStockProducts; track product.id ?? product.codigoProduto) {
              <div class="product-stock-item" [class.low-stock]="isLowStock(product)">
                <div>
                  <strong>{{ product.nome }}</strong>
                  <small>Código: {{ product.codigoProduto }} · Série: {{ product.codigoSerie }}</small>
                </div>
                <div class="product-stock-quantity">
                  <span>Disponível</span>
                  <strong>{{ product.estoqueAtual }} un.</strong>
                </div>
                <div class="product-stock-minimum">
                  <span>Mínimo: {{ product.estoqueMinimo ?? 5 }} un.</span>
                </div>
              </div>
            }
          </div>
        </section>
      </div>
    }

    @if (completedHistoryModalVisible) {
      <div class="list-overlay" (click)="closeCompletedHistoryModal()">
        <section class="list-dialog" role="dialog" aria-modal="true" aria-label="Histórico de concluídos" (click)="$event.stopPropagation()">
          <div class="list-dialog-head">
            <h2>Histórico de Concluídos</h2>
            <button type="button" class="icon-close" aria-label="Fechar histórico de concluídos" (click)="closeCompletedHistoryModal()">×</button>
          </div>

          <div class="history-list modal-scroll">
            @for (patient of completedHistoryAll; track patient.id ?? patient.codigoIdentificacao ?? patient.nome) {
              <button type="button" class="history-entry" (click)="openDrawerFromCompletedHistory(patient)">
                <span class="history-avatar">{{ getInitial(patient.nome) }}</span>
                <div class="history-entry-text">
                  <strong>{{ patient.nome }}</strong>
                  <small>{{ patient.codigoIdentificacao || '—' }}</small>
                  <small>Cadastrado: {{ formatDateTime(getPatientCreatedDate(patient)) }}</small>
                  <small>Atualizado: {{ formatDateTime(getPatientUpdatedDate(patient)) }}</small>
                </div>
              </button>
            }
          </div>
        </section>
      </div>
    }

    @if (selectedPatient) {
      <div class="drawer-overlay" (click)="closeDrawer()">
        <aside class="drawer" (click)="$event.stopPropagation()">
          <div class="drawer-head">
            <div class="drawer-title-row">
              <span class="drawer-avatar">{{ getInitial(selectedPatient.nome) }}</span>
              <div>
                <h3>{{ selectedPatient.nome }}</h3>
                <span class="status-badge" [class]="'status-badge tone-' + getStatusMeta(selectedPatient).tone">{{ getStatusMeta(selectedPatient).label }}</span>
              </div>
            </div>

            <div class="drawer-actions">
              <button type="button" class="icon-button" aria-label="Editar paciente" (click)="toggleDrawerEdit()">✎</button>
              <button type="button" class="icon-button close" aria-label="Fechar detalhes do paciente" (click)="closeDrawer()">×</button>
            </div>
          </div>

          @if (!drawerEditMode) {
            <div class="drawer-section">
              <div class="drawer-label">Dados</div>
              <dl class="details-grid">
                <div>
                  <dt>Rastreio</dt>
                  <dd class="code-id-row">
                    <span>{{ selectedPatient.codigoRastreio || '—' }}</span>
                    <button type="button" class="copy-code-button" aria-label="Copiar código de rastreio" (click)="copyRastreio()">⎘</button>
                  </dd>
                </div>
                <div>
                  <dt>Telefone</dt>
                  <dd>{{ formatPhone(selectedPatient.telefone) || '—' }}</dd>
                </div>
                <div>
                  <dt>Kits</dt>
                  <dd>{{ selectedPatient.quantidadeKits || 0 }}</dd>
                </div>
                <div>
                  <dt>Código ID</dt>
                  <dd class="code-id-row">
                    <span>{{ selectedPatient.codigoIdentificacao || '—' }}</span>
                    <button type="button" class="copy-code-button" aria-label="Copiar código de identificação" (click)="copyCodeId()">⎘</button>
                  </dd>
                </div>
                <div>
                  <dt>Cadastrado em</dt>
                  <dd>{{ formatDateTime(getPatientCreatedDate(selectedPatient)) }}</dd>
                </div>
                <div>
                  <dt>Atualizado em</dt>
                  <dd>{{ formatDateTime(getPatientUpdatedDate(selectedPatient)) }}</dd>
                </div>
              </dl>
            </div>
          } @else {
            <form class="drawer-form" (ngSubmit)="saveDrawer()">
              <div class="drawer-section">
                <div class="drawer-label">Editar dados</div>
                <div class="drawer-fields">
                  <label>
                    <span>Nome</span>
                    <input name="drawerNome" [(ngModel)]="drawerModel.nome" />
                  </label>
                  <label>
                    <span>Telefone</span>
                    <input name="drawerTelefone" [value]="formatPhone(drawerModel.telefone)" (input)="onDrawerPhoneInput(phoneDrawer.value)" #phoneDrawer />
                  </label>
                  <label>
                    <span>Kits</span>
                    <input name="drawerKits" type="number" [(ngModel)]="drawerModel.quantidadeKits" disabled />
                    <small>Altere os itens na página Novo Paciente.</small>
                  </label>
                  <label>
                    <span>Código de rastreio</span>
                    <div class="field-copy-row">
                      <input name="drawerTrack" [value]="drawerModel.codigoRastreio" (input)="onDrawerTrackInput(trackDrawer.value)" #trackDrawer />
                      <button type="button" class="copy-code-button" (click)="copyRastreio()">⎘</button>
                    </div>
                  </label>
                  <label>
                    <span>Data de entrega</span>
                    <input name="drawerDataEntrega" type="datetime-local" [(ngModel)]="drawerModel.dataEntrega" />
                  </label>
                  <fieldset class="delivery-choice full-width">
                    <legend>Entrega atrasada?</legend>
                    <label>
                      <input type="radio" name="drawerAtrasado" value="sim" [(ngModel)]="drawerModel.atrasado" />
                      <span>Sim</span>
                    </label>
                    <label>
                      <input type="radio" name="drawerAtrasado" value="nao" [(ngModel)]="drawerModel.atrasado" />
                      <span>Não</span>
                    </label>
                  </fieldset>
                  <fieldset class="delivery-choice full-width">
                    <legend>Kit entregue?</legend>
                    <label>
                      <input type="radio" name="drawerEntregue" value="sim" [(ngModel)]="drawerModel.kitEntregueHoje" />
                      <span>Sim</span>
                    </label>
                    <label>
                      <input type="radio" name="drawerEntregue" value="nao" [(ngModel)]="drawerModel.kitEntregueHoje" />
                      <span>Não</span>
                    </label>
                  </fieldset>
                  <label class="full-width">
                    <span>Observações</span>
                    <textarea name="drawerObs" [(ngModel)]="drawerModel.observacoes" rows="3"></textarea>
                  </label>

                </div>
              </div>

              <div class="drawer-inline-actions">
                <button type="button" class="secondary" (click)="toggleDrawerEdit()">Cancelar</button>
                <button type="submit" class="success" [disabled]="savingDrawer">{{ savingDrawer ? 'Salvando...' : 'Salvar' }}</button>
              </div>
              @if (drawerError) {
                <p class="form-error">{{ drawerError }}</p>
              }
            </form>
          }

          <div class="drawer-section">
            <div class="drawer-label">Linha do tempo</div>
            <div class="timeline-row">
              @for (item of drawerTimeline; track item.key) {
                <div class="timeline-step" [class]="'timeline-step state-' + item.state">
                  <span class="timeline-dot">{{ getTimelineIcon(item.key) }}</span>
                  <small class="timeline-stage">{{ getTimelineStageLabel(item.key) }}</small>
                  <strong>{{ item.title }}</strong>
                  <span class="timeline-state" [class]="'timeline-state state-' + item.state">{{ getTimelineStateLabel(item.state) }}</span>
                  <small class="timeline-date">{{ formatDateTime(item.date) || '—' }}</small>
                  <button type="button" class="timeline-pencil" (click)="openTimelineEditor(item.key)">✎</button>

                  @if (isTimelineEditorOpen(item.key)) {
                    <div class="timeline-inline-editor">
                      <select name="timelineEditorStatus" [(ngModel)]="timelineEditorStatus">
                        <option value="completed">Concluído</option>
                        <option value="pending">Pendente</option>
                      </select>
                      <input name="timelineEditorDate" type="datetime-local" [(ngModel)]="timelineEditorDate" [disabled]="timelineEditorStatus === 'pending'" />
                      <div class="timeline-inline-actions">
                        <button type="button" class="timeline-apply" [disabled]="savingDrawer" (click)="saveTimelineEditor()">✓</button>
                        <button type="button" class="timeline-cancel" [disabled]="savingDrawer" (click)="cancelTimelineEditor()">×</button>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
          </div>

          <div class="drawer-section conclude-card">
            <div class="drawer-label">Concluir etapa atual</div>
            <label>
              <span>Data e hora da conclusão</span>
              <input name="drawerCompleteDate" type="datetime-local" [(ngModel)]="drawerCompleteDate" />
            </label>
            <button type="button" class="success conclude-button" [disabled]="savingDrawer" (click)="markAsCompleted()">
              {{ savingDrawer ? 'Salvando...' : 'Marcar concluída' }}
            </button>
            @if (drawerActionMessage) {
              <p class="drawer-action-success">{{ drawerActionMessage }}</p>
            }
            @if (drawerError) {
              <p class="form-error">{{ drawerError }}</p>
            }
          </div>
        </aside>
      </div>
    }

    @if (trackCodePromptVisible) {
      <div class="result-overlay" (click)="closeTrackCodePrompt()">
        <section class="result-dialog track-code-dialog" role="dialog" aria-modal="true" aria-label="Código de rastreio obrigatório" (click)="$event.stopPropagation()">
          <h2>Código de rastreio obrigatório</h2>
          <p>Antes de concluir o envio para Centro de Amostras Luminara, informe o código de rastreio.</p>

          <label class="track-code-field">
            <span>Código de rastreio</span>
            <input name="trackCodePrompt" [(ngModel)]="trackCodePromptValue" placeholder="AA123456789BR" maxlength="13" />
          </label>

          @if (trackCodePromptError) {
            <p class="form-error">{{ trackCodePromptError }}</p>
          }

          <div class="result-actions">
            <button type="button" class="secondary" (click)="closeTrackCodePrompt()">Cancelar</button>
            <button type="button" class="success" (click)="confirmTrackCodePrompt()">Salvar código</button>
          </div>
        </section>
      </div>
    }
  `,
  styles: [
    `
      .page-shell {
        max-width: 1180px;
        margin: 0 auto;
        padding: 0.75rem 0.2rem 1.6rem;
      }

      .page-header {
        margin-bottom: 1.25rem;
      }

      .page-header h1 {
        margin: 0;
        font-size: clamp(1.75rem, 2.5vw, 2.15rem);
        color: #102f63;
        font-weight: 800;
        letter-spacing: -0.02em;
      }

      .cards-row {
        display: grid;
        grid-template-columns: repeat(8, minmax(0, 1fr));
        gap: 0.65rem;
        margin-bottom: 1rem;
      }

      .metric-card,
      .table-panel,
      .history-panel,
      .drawer {
        background: #ffffff;
        border: 1px solid #aebfd3;
        box-shadow: 0 10px 24px rgba(23, 56, 111, 0.08);
      }

      .metric-card {
        --metric-accent: #d9e0ec;
        --metric-surface: #f8fbff;
        --metric-icon-surface: #ecf2fb;
        --metric-icon-color: #314864;
        min-height: 126px;
        border-radius: 0.85rem;
        border-top-color: #b8c9dc;
        border-bottom-color: #9fb4ca;
        padding: 0.9rem 0.8rem 0.9rem 0.78rem;
        display: flex;
        gap: 0.65rem;
        align-items: center;
        border-left-width: 4px;
        width: 100%;
        text-align: left;
        border-left-color: var(--metric-accent);
        background: linear-gradient(180deg, #ffffff, var(--metric-surface));
        cursor: default;
        transition: transform 0.18s ease, box-shadow 0.18s ease, background 0.18s ease, border-color 0.18s ease, border-left-color 0.18s ease;
      }

      .metric-card.is-filter-card {
        cursor: pointer;
      }

      .metric-card.is-active {
        border-color: #124a9c;
        border-left-color: #124a9c;
        background: linear-gradient(180deg, #f7fbff, #e5f0ff);
        box-shadow: 0 12px 24px rgba(18, 74, 156, 0.2);
      }

      .metric-card.is-active strong,
      .metric-card.is-active span {
        color: #0e336b;
      }

      .metric-card strong {
        display: block;
        font-size: 1.85rem;
        line-height: 1;
      }

      .metric-card span {
        font-size: 0.76rem;
        text-transform: uppercase;
        letter-spacing: 0.075em;
        color: #2f3e57;
        font-weight: 600;
      }

      .metric-icon {
        width: 2.55rem;
        height: 2.55rem;
        border-radius: 0.82rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: linear-gradient(145deg, #f5f8fe, var(--metric-icon-surface));
        color: var(--metric-icon-color);
        font-size: 1.16rem;
        flex: 0 0 auto;
        box-shadow: inset 0 0 0 1px rgba(130, 155, 194, 0.24);
      }

      .metric-card.is-active .metric-icon {
        background: linear-gradient(145deg, #e8f2ff, #d8e8ff);
        color: #124a9c;
      }

      .metric-key-stock {
        --metric-accent: #1f3f69;
        --metric-surface: #eef4fb;
        --metric-icon-surface: #dfeaf8;
        --metric-icon-color: #1f3f69;
      }

      .metric-key-stock-left {
        --metric-accent: #506a8d;
        --metric-surface: #f3f7fc;
        --metric-icon-surface: #e5eef9;
        --metric-icon-color: #385374;
      }

      .metric-key-delivered {
        --metric-accent: #2f9960;
        --metric-surface: #effaf3;
        --metric-icon-surface: #dbf0e1;
        --metric-icon-color: #1f7a48;
      }

      .metric-key-collection-in-progress {
        --metric-accent: #e0b044;
        --metric-surface: #fff8e8;
        --metric-icon-surface: #ffeec8;
        --metric-icon-color: #9a6a0a;
      }

      .metric-key-collection-done {
        --metric-accent: #1db26b;
        --metric-surface: #ecfbf3;
        --metric-icon-surface: #d5f5e5;
        --metric-icon-color: #198f57;
      }

      .metric-key-in-hand-br {
        --metric-accent: #0f9ab8;
        --metric-surface: #eaf9fd;
        --metric-icon-surface: #d2f1f8;
        --metric-icon-color: #0b6f85;
      }

      .metric-key-sent-luminara {
        --metric-accent: #cc5a2b;
        --metric-surface: #fff1eb;
        --metric-icon-surface: #ffe0d3;
        --metric-icon-color: #9c3f1b;
      }

      .metric-key-result-ready {
        --metric-accent: #7d56d8;
        --metric-surface: #f5f1ff;
        --metric-icon-surface: #e7dcff;
        --metric-icon-color: #5a3db3;
      }

      .metric-tone-stock {
        border-left-color: #1f3f69;
      }

      .metric-tone-stock strong {
        color: #162d4f;
      }

      .metric-tone-neutral {
        border-left-color: #cfd7e4;
      }

      .metric-tone-warning {
        border-left-color: #e0b044;
      }

      .metric-tone-info {
        border-left-color: #e0b044;
      }

      .metric-tone-danger {
        border-left-color: #cd3f3f;
      }

      .metric-tone-success {
        border-left-color: #2f9960;
      }

      .dashboard-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.8fr) 280px;
        gap: 1rem;
        align-items: start;
      }

      .table-panel,
      .history-panel {
        border-radius: 1rem;
        padding: 1rem;
      }

      .table-panel,
      .history-panel {
        border-color: #aebfd3;
      }

      .panel-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
        margin-bottom: 1rem;
      }

      .panel-header h2 {
        margin: 0;
        font-size: 0.92rem;
        text-transform: uppercase;
        letter-spacing: 0.12em;
        color: #102f63;
        font-weight: 800;
      }

      .panel-header.compact h2 {
        text-transform: uppercase;
        letter-spacing: 0.075em;
        color: #304d73;
        font-size: 0.92rem;
        font-weight: 800;
      }

      .panel-header strong {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 1.35rem;
        height: 1.35rem;
        padding: 0 0.4rem;
        border-radius: 999px;
        background: #e6f4ea;
        color: #1f7a38;
        font-size: 0.75rem;
      }

      .search-box {
        width: min(320px, 100%);
        position: relative;
      }

      .search-box span {
        position: absolute;
        left: 0.75rem;
        top: 50%;
        transform: translateY(-50%);
        color: #18a6c8;
      }

      .search-box input,
      .drawer-form input,
      .drawer-form select,
      .drawer-form textarea {
        width: 100%;
        border: 1px solid #e1e7f0;
        border-radius: 0.72rem;
        background: white;
        padding: 0.78rem 0.92rem;
      }

      .search-box input {
        padding-left: 2rem;
      }

      .search-box input:focus,
      .drawer-form input:focus,
      .drawer-form select:focus,
      .drawer-form textarea:focus {
        outline: none;
        border-color: #3f76d8;
        box-shadow: 0 0 0 3px rgba(63, 118, 216, 0.12);
      }

      table {
        width: 100%;
        border-collapse: collapse;
      }

      th {
        text-align: left;
        color: #70809a;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        font-size: 0.72rem;
        font-weight: 700;
        padding: 0 0 0.8rem;
      }

      td {
        padding: 0.82rem 0;
        border-top: 1px solid #eef1f6;
        color: #1f2b3d;
        font-size: 0.93rem;
        vertical-align: middle;
      }

      tbody tr {
        cursor: pointer;
      }

      tbody tr:hover {
        background: rgba(245, 248, 253, 0.75);
      }

      .cell-arrow {
        color: #7f8ca3;
        text-align: right;
      }

      .empty-cell,
      .empty-state,
      .history-entry small,
      .timeline-step small,
      .form-error {
        color: #728096;
        font-size: 0.88rem;
      }

      .history-list {
        display: grid;
        gap: 0.5rem;
      }

      .product-stock-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.8rem;
      }

      .stock-summary p {
        margin: 0;
        color: #4a566d;
      }

      .alert-heading {
        color: #ad2d2d;
      }

      .history-summary {
        display: grid;
        gap: 0.75rem;
      }

      .history-summary p {
        margin: 0;
        color: #4a566d;
      }

      .open-list-button {
        width: fit-content;
        border: 1px solid #d7e4fb;
        border-radius: 0.72rem;
        background: #f7fbff;
        color: #103f8d;
        padding: 0.46rem 0.8rem;
        font-weight: 700;
      }

      .open-list-button[disabled] {
        opacity: 0.7;
        cursor: not-allowed;
      }

      .history-entry {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 0.8rem;
        border: none;
        background: transparent;
        padding: 0.2rem 0;
        text-align: left;
      }

      .history-entry-text {
        display: grid;
        gap: 0.15rem;
        min-width: 0;
      }

      .history-entry-text strong,
      .history-entry-text small {
        display: block;
      }

      .history-avatar,
      .drawer-avatar {
        width: 2rem;
        height: 2rem;
        border-radius: 999px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: 700;
        color: white;
        background: #0b4ba8;
      }

      .status-badge {
        display: inline-flex;
        align-items: center;
        width: fit-content;
        padding: 0.22rem 0.55rem;
        border-radius: 999px;
        font-size: 0.76rem;
        font-weight: 700;
        border: 1px solid transparent;
      }

      .status-badge.tone-neutral,
      .status-badge.tone-draft {
        background: transparent;
        color: #54627a;
        border-color: #d2d9e5;
      }

      .status-badge.tone-warning,
      .status-badge.tone-info {
        background: #fff2d6;
        color: #8e6208;
        border-color: #f2d79a;
      }

      .status-badge.tone-success {
        background: #e7f6ea;
        color: #1f7a38;
        border-color: #bde4c7;
      }

      .status-badge.tone-danger {
        background: #ffe8e8;
        color: #ad2d2d;
        border-color: #f1b6b6;
      }

      .list-overlay {
        position: fixed;
        inset: 0;
        background: rgba(17, 24, 39, 0.45);
        display: grid;
        place-items: center;
        padding: 1rem;
        z-index: 50;
      }

      .list-dialog {
        width: min(860px, 100%);
        max-height: min(86vh, 860px);
        background: #fff;
        border-radius: 1rem;
        box-shadow: 0 24px 70px rgba(0, 0, 0, 0.24);
        padding: 1.2rem;
        display: grid;
        gap: 0.95rem;
      }

      .result-dialog {
        width: min(540px, 100%);
        background: #fff;
        border-radius: 1rem;
        box-shadow: 0 24px 70px rgba(0, 0, 0, 0.24);
        padding: 1.4rem;
        display: grid;
        gap: 1rem;
      }

      .track-code-dialog {
        gap: 0.9rem;
      }

      .track-code-field {
        display: grid;
        gap: 0.35rem;
      }

      .track-code-field span {
        color: #627085;
        font-size: 0.9rem;
        font-weight: 600;
      }

      .track-code-field input {
        width: 100%;
        border: 1px solid #e1e7f0;
        border-radius: 0.72rem;
        background: white;
        padding: 0.78rem 0.92rem;
      }

      .list-dialog-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.8rem;
      }

      .list-dialog-head h2 {
        margin: 0;
      }

      .icon-close {
        border: 1px solid #dbe3f2;
        border-radius: 0.6rem;
        background: #fff;
        width: 2rem;
        height: 2rem;
        font-size: 1.2rem;
        line-height: 1;
      }

      .modal-scroll {
        max-height: min(64vh, 620px);
        overflow: auto;
        padding-right: 0.2rem;
      }

      .drawer-overlay {
        position: fixed;
        inset: 4.6rem 0 0 0;
        z-index: 26;
        background: rgba(10, 18, 34, 0.18);
        display: flex;
        justify-content: flex-end;
        padding: 0.7rem 0.7rem 0.7rem 0;
      }

      .drawer {
        width: min(540px, 100%);
        border-radius: 1.2rem;
        padding: 1.1rem;
        overflow: auto;
        height: calc(100vh - 5.3rem);
      }

      .drawer-head,
      .drawer-title-row,
      .drawer-actions,
      .drawer-inline-actions {
        display: flex;
        align-items: center;
      }

      .drawer-head {
        justify-content: space-between;
        gap: 1rem;
        margin-bottom: 1.1rem;
      }

      .drawer-title-row {
        gap: 0.9rem;
      }

      .drawer-title-row h3 {
        margin: 0 0 0.35rem;
        font-size: 1.7rem;
      }

      .drawer-actions {
        gap: 0.45rem;
      }

      .icon-button {
        width: 2.25rem;
        height: 2.25rem;
        border-radius: 999px;
        border: 1px solid #e5e9f0;
        background: #ffffff;
        color: #f08b1f;
        font-size: 1.02rem;
      }

      .icon-button.close {
        color: #8f9bb0;
      }

      .drawer-section {
        margin-bottom: 1.25rem;
      }

      .drawer-label {
        margin-bottom: 0.85rem;
        text-transform: uppercase;
        letter-spacing: 0.16em;
        font-size: 0.8rem;
        color: #5c677c;
        font-weight: 700;
      }

      .details-grid,
      .drawer-fields {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 1rem;
      }

      .details-grid div,
      .drawer-fields label {
        display: grid;
        gap: 0.35rem;
      }

      .field-copy-row {
        display: flex;
        align-items: center;
        gap: 0.45rem;
      }

      .field-copy-row input {
        flex: 1 1 auto;
        min-width: 0;
      }

      .details-grid dt,
      .drawer-fields label span {
        color: #627085;
        font-size: 0.9rem;
        font-weight: 600;
      }

      .details-grid dd {
        margin: 0;
        color: #1a2334;
        font-size: 1rem;
      }

      .code-id-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.55rem;
      }

      .copy-code-button {
        border: 1px solid #dde4ef;
        background: #f8fbff;
        color: #8b95a9;
        width: 1.8rem;
        height: 1.8rem;
        border-radius: 0.45rem;
        flex: 0 0 auto;
      }

      .drawer-fields .full-width {
        grid-column: 1 / -1;
      }

      .delivery-choice {
        margin: 0;
        border: 1px solid #e2e7f0;
        border-radius: 0.72rem;
        padding: 0.7rem 0.85rem;
        display: flex;
        align-items: center;
        gap: 1rem;
        flex-wrap: wrap;
      }

      .delivery-choice legend {
        padding: 0 0.2rem;
        color: #627085;
        font-size: 0.86rem;
        font-weight: 700;
      }

      .delivery-choice label {
        display: inline-flex;
        align-items: center;
        gap: 0.45rem;
      }

      .delivery-choice input {
        width: auto;
        margin: 0;
      }

      .drawer-fields textarea {
        resize: vertical;
      }

      .drawer-inline-actions {
        justify-content: flex-end;
        gap: 0.7rem;
        margin-bottom: 0.5rem;
      }

      .secondary,
      .success {
        border-radius: 0.72rem;
        padding: 0.78rem 1.1rem;
        font-weight: 700;
        border: 1px solid transparent;
      }

      .secondary {
        background: white;
        color: #364255;
        border-color: #dfe5ef;
      }

      .success {
        background: #18a54b;
        color: white;
      }

      .success[disabled] {
        opacity: 0.7;
        cursor: not-allowed;
      }

      .timeline-row {
        display: flex;
        gap: 0;
        overflow-x: auto;
        overflow-y: hidden;
        margin-top: 1.05rem;
        padding-top: 0.35rem;
        padding-bottom: 0.3rem;
      }

      .timeline-step {
        position: relative;
        display: grid;
        gap: 0.24rem;
        min-width: 152px;
        padding-top: 2.4rem;
        padding-right: 0.7rem;
      }

      .timeline-step::before {
        content: '';
        position: absolute;
        top: 1.1rem;
        left: 0;
        right: 0;
        height: 2px;
        background: #d8dfea;
      }

      .timeline-step:first-child::before {
        left: 1.2rem;
      }

      .timeline-step:last-child::before {
        right: 1.2rem;
      }

      .timeline-step .timeline-dot {
        position: absolute;
        top: 0;
        left: 0.35rem;
        width: 1.6rem;
        height: 1.6rem;
        border-radius: 999px;
        border: 2px solid transparent;
        background: #eff8f3;
        color: #247d5a;
        box-shadow: 0 0 0 2px rgba(194, 206, 224, 0.35);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 0.78rem;
        font-weight: 700;
      }

      .timeline-stage {
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #7a879a;
        font-weight: 700;
        font-size: 0.67rem;
      }

      .timeline-step strong {
        color: #152132;
        font-size: 0.88rem;
      }

      .timeline-state {
        width: fit-content;
        border-radius: 999px;
        padding: 0.15rem 0.45rem;
        font-size: 0.72rem;
        font-weight: 700;
      }

      .timeline-state.state-completed {
        background: #e7f6ea;
        color: #1f7a38;
      }

      .timeline-state.state-current {
        background: #fff2d9;
        color: #9a6504;
      }

      .timeline-state.state-upcoming {
        background: transparent;
        color: #54627a;
        border: 1px dashed #d2d9e5;
      }

      .timeline-state.state-overdue {
        background: #ffe8e8;
        color: #ad2d2d;
      }

      .timeline-date {
        white-space: nowrap;
      }

      .state-completed::before,
      .state-current::before {
        background: #3cb777;
      }

      .state-overdue::before {
        background: #d45252;
      }

      .state-completed .timeline-dot,
      .state-current .timeline-dot {
        background: #3cb777;
        border-color: #3cb777;
        box-shadow: 0 0 0 2px #3cb777;
      }

      .state-current .timeline-dot {
        background: #f3b33d;
        border-color: #f3b33d;
        box-shadow: 0 0 0 2px #f3b33d;
      }

      .state-overdue .timeline-dot {
        background: #d45252;
        border-color: #d45252;
        color: white;
        box-shadow: 0 0 0 2px #d45252;
      }

      .timeline-pencil {
        width: 1.2rem;
        height: 1.2rem;
        border: none;
        background: transparent;
        color: #d87a1f;
        font-size: 0.88rem;
        line-height: 1;
        padding: 0;
        justify-self: center;
      }

      .timeline-inline-editor {
        display: grid;
        gap: 0.32rem;
        margin-top: 0.15rem;
        padding: 0.3rem;
        border: 1px solid #e2e8f2;
        border-radius: 0.52rem;
        background: #f8fbff;
      }

      .timeline-inline-editor input,
      .timeline-inline-editor select {
        width: 100%;
        border: 1px solid #dce4f0;
        border-radius: 0.48rem;
        padding: 0.32rem 0.38rem;
        font-size: 0.73rem;
        background: white;
      }

      .timeline-inline-actions {
        display: flex;
        justify-content: center;
        gap: 0.45rem;
      }

      .timeline-apply,
      .timeline-cancel {
        width: 1.3rem;
        height: 1.3rem;
        border-radius: 0.32rem;
        border: none;
        font-size: 0.9rem;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .timeline-apply {
        background: #18a54b;
        color: white;
      }

      .timeline-cancel {
        background: transparent;
        color: #57647a;
      }

      .conclude-card {
        border: 1px solid #e8edf4;
        border-radius: 0.9rem;
        padding: 0.85rem;
        background: #fbfdfd;
      }

      .conclude-card label {
        display: grid;
        gap: 0.4rem;
      }

      .conclude-button {
        margin-top: 0.8rem;
      }

      .form-error {
        margin: 0;
        color: #b32b35;
      }

      @media (max-width: 1220px) {
        .cards-row {
          grid-template-columns: repeat(4, minmax(0, 1fr));
        }
      }

      @media (max-width: 1024px) {
        .dashboard-grid {
          grid-template-columns: 1fr;
        }
      }

      @media (max-width: 640px) {
        .cards-row,
        .timeline-row,
        .details-grid,
        .drawer-fields {
          grid-template-columns: 1fr;
        }

        .panel-header {
          align-items: stretch;
          flex-direction: column;
        }

        .search-box {
          width: 100%;
        }

        .drawer-overlay {
          inset: 3.9rem 0 0 0;
          padding: 0;
        }

        .drawer {
          width: 100%;
          border-radius: 0;
          height: calc(100vh - 3.9rem);
        }
      }
    `
  ]
})
export class DashboardComponent implements OnInit {
  totalKits = 0;
  loadError = '';
  products: Produto[] = [];
  lowStockProducts: Produto[] = [];
  patients: NovoPaciente[] = [];
  searchTerm = '';
  selectedWorkflowFilters: PatientWorkflowKey[] = [];
  stockProductsModalVisible = false;
  completedHistoryModalVisible = false;
  selectedPatient?: NovoPaciente;
  drawerEditMode = false;
  drawerModel: DrawerPatientForm = this.createDrawerModel();
  drawerTimeline: PatientTimelineItem[] = [];
  timelineEditorKey?: PatientTimelineItem['key'];
  timelineEditorStatus: 'completed' | 'pending' = 'completed';
  timelineEditorDate = '';
  stagePending = {
    stockLeft: false,
    delivered: false,
    collectionInProgress: false,
    collectionDone: false,
    inHandBr: false,
    sentLuminara: false,
    resultReady: false
  };
  drawerError = '';
  drawerActionMessage = '';
  drawerCompleteDate = '';
  savingDrawer = false;
  trackCodePromptVisible = false;
  trackCodePromptValue = '';
  trackCodePromptError = '';
  pendingTrackCodeAction: 'drawer' | 'timeline' | null = null;
  pendingTrackCodeSuccessMessage = '';

  readonly formatPhone = formatPhone;
  constructor(
    private readonly novoPacienteService: NovoPacienteService,
    private readonly produtoService: ProdutoService,
    private readonly cdr: ChangeDetectorRef,
    private readonly destroyRef: DestroyRef
  ) {}

  ngOnInit() {
    this.produtoService.produtos$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((items) => {
      this.products = items;
      this.totalKits = sumProdutosEmEstoque(items);
      this.lowStockProducts = getProdutosEmEstoqueBaixo(items);
      this.cdr.markForCheck();
    });

    this.novoPacienteService.registros$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((items) => {
      this.patients = [...items];
      if (this.selectedPatient?.id) {
        const updatedSelection = items.find((patient) => patient.id === this.selectedPatient?.id);
        if (updatedSelection) {
          this.selectedPatient = updatedSelection;
          this.drawerTimeline = buildPatientTimeline(updatedSelection);
          if (!this.drawerEditMode) {
            this.drawerModel = this.toDrawerModel(updatedSelection);
          }
        }
      }
      this.cdr.markForCheck();
    });

    this.novoPacienteService.loadAll().subscribe({
      error: (error) => {
        this.loadError = extractApiErrorMessage(error, 'Não foi possível carregar os pacientes.');
        this.cdr.markForCheck();
      }
    });
    this.produtoService.loadAll().subscribe({
      error: (error) => {
        this.loadError = extractApiErrorMessage(error, 'Não foi possível carregar os produtos.');
        this.cdr.markForCheck();
      }
    });
  }

  get workflowCards(): WorkflowCard[] {
    const activePatients = this.patients.filter((patient) => !isDraftPatient(patient));
    const counters = countPatientsByWorkflow(activePatients);
    const hasOverdueAtStage = (key: PatientWorkflowKey) => activePatients.some((patient) => patient.atrasado && getPatientStatusMeta(patient).key === key);
    const getStageTone = (key: PatientWorkflowKey): PatientBadgeTone => {
      if (hasOverdueAtStage(key)) {
        return 'danger';
      }

      return key === 'result-ready' ? 'success' : 'warning';
    };

    return [
      { key: 'stock', label: 'Estoque atual', value: this.totalKits, tone: 'stock', icon: '📦' },
      { key: 'stock-left', label: 'Kit saiu do estoque', value: counters['stock-left'], tone: getStageTone('stock-left'), icon: '📦', filterKey: 'stock-left' },
      { key: 'delivered', label: 'Kit entregue ao paciente', value: counters.delivered, tone: getStageTone('delivered'), icon: '👤', filterKey: 'delivered' },
      { key: 'collection-in-progress', label: 'Coleta em processo', value: counters['collection-in-progress'], tone: getStageTone('collection-in-progress'), icon: '🔬', filterKey: 'collection-in-progress' },
      { key: 'collection-done', label: 'Coleta realizada', value: counters['collection-done'], tone: getStageTone('collection-done'), icon: '✅', filterKey: 'collection-done' },
      { key: 'in-hand-br', label: 'Em mão Centro de Amostras Brasil', value: counters['in-hand-br'], tone: getStageTone('in-hand-br'), icon: 'BR', filterKey: 'in-hand-br' },
      { key: 'sent-luminara', label: 'Enviado para Centro de Amostras Luminara', value: counters['sent-luminara'], tone: getStageTone('sent-luminara'), icon: '✈️', filterKey: 'sent-luminara' },
      { key: 'result-ready', label: 'Resultado pronto', value: counters['result-ready'], tone: getStageTone('result-ready'), icon: '📊', filterKey: 'result-ready' }
    ];
  }

  isLowStock(product: Produto): boolean {
    return product.estoqueAtual <= (product.estoqueMinimo ?? 5);
  }

  get filteredPatients(): NovoPaciente[] {
    const query = this.searchTerm.trim().toLowerCase();
    return this.patients
      .filter((patient) => !isDraftPatient(patient))
      .filter((patient) => this.matchesWorkflowFilters(patient))
      .filter((patient) => !query || getPatientSearchValue(patient).toLowerCase().includes(query))
      .sort((a, b) => this.comparePatientsByWorkflow(a, b));
  }

  get completedHistory(): NovoPaciente[] {
    return this.completedHistoryAll
      .slice(0, 6);
  }

  get completedHistoryAll(): NovoPaciente[] {
    return this.patients
      .filter((patient) => this.matchesWorkflowFilters(patient))
      .filter((patient) => buildPatientTimeline(patient).every((step) => step.state === 'completed'))
      .sort((a, b) => this.comparePatientsByWorkflow(a, b));
  }

  getStatusMeta(patient: NovoPaciente) {
    return getPatientStatusMeta(patient);
  }

  private comparePatientsByWorkflow(a: NovoPaciente, b: NovoPaciente): number {
    const workflowA = getPatientWorkflowKey(a);
    const workflowB = getPatientWorkflowKey(b);
    const rankA = dashboardWorkflowOrder.indexOf(workflowA);
    const rankB = dashboardWorkflowOrder.indexOf(workflowB);

    if (rankA !== rankB) {
      return rankA - rankB;
    }

    return (getPatientPrimaryDate(a) ?? '').localeCompare(getPatientPrimaryDate(b) ?? '');
  }

  isCardSelected(card: WorkflowCard): boolean {
    return !!card.filterKey && this.selectedWorkflowFilters.includes(card.filterKey);
  }

  getCardClass(card: WorkflowCard): string {
    const classes = ['metric-card', `metric-tone-${card.tone}`];
    if (card.filterKey) {
      classes.push('is-filter-card');
    }
    if (this.isCardSelected(card)) {
      classes.push('is-active');
    }
    return classes.join(' ');
  }

  toggleWorkflowCard(card: WorkflowCard) {
    if (!card.filterKey) {
      return;
    }

    const alreadySelected = this.selectedWorkflowFilters.includes(card.filterKey);
    const nextFilters = alreadySelected
      ? this.selectedWorkflowFilters.filter((key) => key !== card.filterKey)
      : [...this.selectedWorkflowFilters, card.filterKey];

    const totalFilterCards = this.workflowCards.filter((item) => !!item.filterKey).length;
    this.selectedWorkflowFilters = nextFilters.length === totalFilterCards ? [] : nextFilters;
    this.cdr.markForCheck();
  }

  openCompletedHistoryModal() {
    if (this.completedHistoryAll.length === 0) {
      return;
    }
    this.completedHistoryModalVisible = true;
  }

  openStockProductsModal() {
    if (this.lowStockProducts.length === 0) {
      return;
    }
    this.stockProductsModalVisible = true;
  }

  closeStockProductsModal() {
    this.stockProductsModalVisible = false;
  }

  closeCompletedHistoryModal() {
    this.completedHistoryModalVisible = false;
  }

  openDrawerFromCompletedHistory(patient: NovoPaciente) {
    this.closeCompletedHistoryModal();
    this.openDrawer(patient);
  }

  openDrawer(patient: NovoPaciente) {
    this.selectedPatient = patient;
    this.drawerEditMode = false;
    this.drawerError = '';
    this.drawerActionMessage = '';
    this.drawerModel = this.toDrawerModel(patient);
    this.syncStagePendingFromModel();
    this.drawerTimeline = buildPatientTimeline(patient);
    this.cancelTimelineEditor();
    this.drawerCompleteDate = '';
    this.cdr.markForCheck();
  }

  closeDrawer() {
    this.selectedPatient = undefined;
    this.drawerEditMode = false;
    this.drawerError = '';
    this.drawerActionMessage = '';
    this.drawerCompleteDate = '';
    this.drawerModel = this.createDrawerModel();
    this.resetStagePending();
    this.drawerTimeline = [];
    this.cancelTimelineEditor();
    this.cdr.markForCheck();
  }

  toggleDrawerEdit() {
    this.drawerEditMode = !this.drawerEditMode;
    this.drawerError = '';
    this.drawerActionMessage = '';
    if (this.selectedPatient && this.drawerEditMode) {
      this.drawerModel = this.toDrawerModel(this.selectedPatient);
      this.syncStagePendingFromModel();
    }
    if (this.drawerEditMode) {
      this.cancelTimelineEditor();
    }
    this.cdr.markForCheck();
  }

  copyCodeId() {
    const code = this.selectedPatient?.codigoIdentificacao;
    if (!code || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }

    navigator.clipboard.writeText(code);
    this.drawerActionMessage = 'Código ID copiado.';
    this.cdr.markForCheck();
  }

  copyRastreio() {
    const code = this.selectedPatient?.codigoRastreio ?? this.drawerModel.codigoRastreio;
    if (!code || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }

    navigator.clipboard.writeText(code);
    this.drawerActionMessage = 'Código de rastreio copiado.';
    this.cdr.markForCheck();
  }

  onDrawerPhoneInput(value: string) {
    this.drawerModel.telefone = onlyDigits(value);
  }

  onDrawerTrackInput(value: string) {
    this.drawerModel.codigoRastreio = normalizeRastreio(value);
  }

  getTimelineDateInput(key: PatientTimelineItem['key']): string {
    if (key === 'stock-left') {
      return this.drawerModel.dataSaidaEstoque ?? '';
    }
    if (key === 'delivered') {
      return this.drawerModel.dataEntrega ?? '';
    }
    if (key === 'collection-in-progress') {
      return this.drawerModel.dataColetaProcesso ?? '';
    }
    if (key === 'collection-done') {
      return this.drawerModel.dataColetaRealizada ?? '';
    }
    if (key === 'in-hand-br') {
      return this.drawerModel.dataEmMaoBrasil ?? '';
    }
    if (key === 'sent-luminara') {
      return this.drawerModel.dataEnviadoLuminara ?? '';
    }
    return this.drawerModel.dataResultadoPronto ?? '';
  }

  isTimelinePending(key: PatientTimelineItem['key']): boolean {
    if (key === 'stock-left') {
      return this.stagePending.stockLeft;
    }
    if (key === 'delivered') {
      return this.stagePending.delivered;
    }
    if (key === 'collection-in-progress') {
      return this.stagePending.collectionInProgress;
    }
    if (key === 'collection-done') {
      return this.stagePending.collectionDone;
    }
    if (key === 'in-hand-br') {
      return this.stagePending.inHandBr;
    }
    if (key === 'sent-luminara') {
      return this.stagePending.sentLuminara;
    }
    return this.stagePending.resultReady;
  }

  onTimelineDateInput(key: PatientTimelineItem['key'], value: string) {
    if (key === 'stock-left') {
      this.drawerModel.dataSaidaEstoque = value;
      this.stagePending.stockLeft = !value;
    } else if (key === 'delivered') {
      this.drawerModel.dataEntrega = value;
      this.stagePending.delivered = !value;
    } else if (key === 'collection-in-progress') {
      this.drawerModel.dataColetaProcesso = value;
      this.stagePending.collectionInProgress = !value;
    } else if (key === 'collection-done') {
      this.drawerModel.dataColetaRealizada = value;
      this.stagePending.collectionDone = !value;
    } else if (key === 'in-hand-br') {
      this.drawerModel.dataEmMaoBrasil = value;
      this.stagePending.inHandBr = !value;
    } else if (key === 'sent-luminara') {
      this.drawerModel.dataEnviadoLuminara = value;
      this.stagePending.sentLuminara = !value;
    } else {
      this.drawerModel.dataResultadoPronto = value;
      this.stagePending.resultReady = !value;
    }
  }

  onTimelineStateChange(key: PatientTimelineItem['key'], value: string) {
    const isPending = value === 'pending';
    if (key === 'stock-left') {
      this.stagePending.stockLeft = isPending;
      if (isPending) {
        this.drawerModel.dataSaidaEstoque = '';
        this.stagePending.delivered = true;
        this.stagePending.collectionInProgress = true;
        this.stagePending.collectionDone = true;
        this.stagePending.inHandBr = true;
        this.stagePending.sentLuminara = true;
        this.stagePending.resultReady = true;
        this.drawerModel.dataEntrega = '';
        this.drawerModel.dataColetaProcesso = '';
        this.drawerModel.dataColetaRealizada = '';
        this.drawerModel.dataEmMaoBrasil = '';
        this.drawerModel.dataEnviadoLuminara = '';
        this.drawerModel.dataResultadoPronto = '';
      }
      return;
    }

    if (key === 'delivered') {
      this.stagePending.delivered = isPending;
      if (isPending) {
        this.drawerModel.dataEntrega = '';
        this.stagePending.collectionInProgress = true;
        this.stagePending.collectionDone = true;
        this.stagePending.inHandBr = true;
        this.stagePending.sentLuminara = true;
        this.stagePending.resultReady = true;
        this.drawerModel.dataColetaProcesso = '';
        this.drawerModel.dataColetaRealizada = '';
        this.drawerModel.dataEmMaoBrasil = '';
        this.drawerModel.dataEnviadoLuminara = '';
        this.drawerModel.dataResultadoPronto = '';
      }
      return;
    }

    if (key === 'collection-in-progress') {
      this.stagePending.collectionInProgress = isPending;
      if (isPending) {
        this.drawerModel.dataColetaProcesso = '';
        this.stagePending.collectionDone = true;
        this.stagePending.inHandBr = true;
        this.stagePending.sentLuminara = true;
        this.stagePending.resultReady = true;
        this.drawerModel.dataColetaRealizada = '';
        this.drawerModel.dataEmMaoBrasil = '';
        this.drawerModel.dataEnviadoLuminara = '';
        this.drawerModel.dataResultadoPronto = '';
      }
      return;
    }

    if (key === 'collection-done') {
      this.stagePending.collectionDone = isPending;
      if (isPending) {
        this.drawerModel.dataColetaRealizada = '';
        this.stagePending.inHandBr = true;
        this.stagePending.sentLuminara = true;
        this.stagePending.resultReady = true;
        this.drawerModel.dataEmMaoBrasil = '';
        this.drawerModel.dataEnviadoLuminara = '';
        this.drawerModel.dataResultadoPronto = '';
      }
      return;
    }

    if (key === 'in-hand-br') {
      this.stagePending.inHandBr = isPending;
      if (isPending) {
        this.drawerModel.dataEmMaoBrasil = '';
        this.stagePending.sentLuminara = true;
        this.stagePending.resultReady = true;
        this.drawerModel.dataEnviadoLuminara = '';
        this.drawerModel.dataResultadoPronto = '';
      }
      return;
    }

    if (key === 'sent-luminara') {
      this.stagePending.sentLuminara = isPending;
      if (isPending) {
        this.drawerModel.dataEnviadoLuminara = '';
        this.stagePending.resultReady = true;
        this.drawerModel.dataResultadoPronto = '';
      }
      return;
    }

    this.stagePending.resultReady = isPending;
    if (isPending) {
      this.drawerModel.dataResultadoPronto = '';
    }
  }

  isTimelineEditorOpen(key: PatientTimelineItem['key']): boolean {
    return this.timelineEditorKey === key;
  }

  openTimelineEditor(key: PatientTimelineItem['key']) {
    this.timelineEditorKey = key;
    this.timelineEditorStatus = this.isTimelinePending(key) ? 'pending' : 'completed';
    this.timelineEditorDate = this.getTimelineDateInput(key);
  }

  cancelTimelineEditor() {
    this.timelineEditorKey = undefined;
    this.timelineEditorStatus = 'completed';
    this.timelineEditorDate = '';
  }

  saveTimelineEditor() {
    if (!this.timelineEditorKey) {
      return;
    }

    const key = this.timelineEditorKey;
    if (this.timelineEditorStatus === 'pending') {
      this.onTimelineStateChange(key, 'pending');
      this.onTimelineDateInput(key, '');
    } else {
      if (!this.canCompleteTimelineStage(key)) {
        return;
      }
      const value = this.timelineEditorDate || this.getNowDateTimeInput();
      this.onTimelineStateChange(key, 'completed');
      this.onTimelineDateInput(key, value);
    }

    this.cancelTimelineEditor();
    this.applyTimelineChanges();
  }

  applyTimelineChanges(successMessage = 'Linha do tempo atualizada.', skipTrackPrompt = false) {
    if (!this.selectedPatient?.id) {
      return;
    }

    this.savingDrawer = true;
    this.drawerError = '';
    this.drawerActionMessage = '';
    this.applyStagePendingToModel();

    const nextStatus = this.resolveStatusFromDrawer();
    if (!skipTrackPrompt && nextStatus === 'Enviado para Centro de Amostras Luminara' && !this.hasTrackCode()) {
      this.requestTrackCodePrompt('timeline', successMessage);
      this.savingDrawer = false;
      return;
    }

    const timelinePayload = {
      nome: this.drawerModel.nome?.trim() || this.selectedPatient.nome,
      codigoRastreio: this.drawerModel.codigoRastreio,
      dataSaidaEstoque: this.drawerModel.dataSaidaEstoque,
      dataEntrega: this.drawerModel.dataEntrega,
      dataColetaProcesso: this.drawerModel.dataColetaProcesso,
      dataColetaRealizada: this.drawerModel.dataColetaRealizada,
      dataEmMaoBrasil: this.drawerModel.dataEmMaoBrasil,
      dataEnviadoLuminara: this.drawerModel.dataEnviadoLuminara,
      kitEntregueHoje: this.drawerModel.kitEntregueHoje,
      statusResultado: this.resolveStatusFromDrawer()
    };

    this.novoPacienteService.update(this.selectedPatient.id, timelinePayload).subscribe({
      next: (patient) => {
        const updatedPatient = { ...patient, ...timelinePayload };
        this.savingDrawer = false;
        this.selectedPatient = updatedPatient;
        this.drawerModel = this.toDrawerModel(updatedPatient);
        this.syncStagePendingFromModel();
        this.drawerTimeline = buildPatientTimeline(updatedPatient);
        this.cancelTimelineEditor();
        this.drawerActionMessage = successMessage;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.savingDrawer = false;
        this.drawerError = extractApiErrorMessage(error, 'Não foi possível atualizar a linha do tempo.');
        this.cdr.markForCheck();
      }
    });
  }

  saveDrawer() {
    if (!this.selectedPatient?.id) {
      return;
    }

    if (!this.drawerModel.nome.trim()) {
      this.drawerError = 'Informe o nome do paciente.';
      this.cdr.markForCheck();
      return;
    }

    this.savingDrawer = true;
    this.drawerError = '';
    this.drawerActionMessage = '';
    this.applyStagePendingToModel();

    const nextStatus = this.resolveStatusFromDrawer();
    if (nextStatus === 'Enviado para Centro de Amostras Luminara' && !this.hasTrackCode()) {
      this.requestTrackCodePrompt('drawer');
      this.savingDrawer = false;
      return;
    }

    this.novoPacienteService.update(this.selectedPatient.id, {
      nome: this.drawerModel.nome.trim(),
      telefone: this.drawerModel.telefone,
      codigoRastreio: this.drawerModel.codigoRastreio,
      observacoes: this.drawerModel.observacoes,
      kitEntregueHoje: this.drawerModel.kitEntregueHoje,
      atrasado: this.drawerModel.atrasado === 'sim' ? true : this.drawerModel.atrasado === 'nao' ? false : undefined,
      dataSaidaEstoque: this.drawerModel.dataSaidaEstoque,
      dataEntrega: this.drawerModel.dataEntrega,
      dataPrevisao: this.drawerModel.dataPrevisao,
      dataColetaProcesso: this.drawerModel.dataColetaProcesso,
      dataColetaRealizada: this.drawerModel.dataColetaRealizada,
      dataEmMaoBrasil: this.drawerModel.dataEmMaoBrasil,
      dataEnviadoLuminara: this.drawerModel.dataEnviadoLuminara,
      statusResultado: this.resolveStatusFromDrawer()
    }).subscribe({
      next: (patient) => {
        this.savingDrawer = false;
        this.selectedPatient = patient;
        this.drawerEditMode = false;
        this.drawerModel = this.toDrawerModel(patient);
        this.syncStagePendingFromModel();
        this.drawerTimeline = buildPatientTimeline(patient);
        this.drawerCompleteDate = '';
        this.drawerActionMessage = 'Dados atualizados com sucesso.';
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.savingDrawer = false;
        this.drawerError = extractApiErrorMessage(error, 'Não foi possível salvar as alterações do paciente.');
        this.cdr.markForCheck();
      }
    });
  }

  closeTrackCodePrompt() {
    this.trackCodePromptVisible = false;
    this.trackCodePromptError = '';
    this.trackCodePromptValue = '';
    this.pendingTrackCodeAction = null;
    this.pendingTrackCodeSuccessMessage = '';
    this.cdr.markForCheck();
  }

  confirmTrackCodePrompt() {
    const code = normalizeRastreio(this.trackCodePromptValue);
    if (!code) {
      this.trackCodePromptError = 'Informe um código de rastreio válido.';
      this.cdr.markForCheck();
      return;
    }

    this.drawerModel.codigoRastreio = code;
    this.trackCodePromptVisible = false;
    this.trackCodePromptError = '';
    this.trackCodePromptValue = code;

    const pendingAction = this.pendingTrackCodeAction;
    const successMessage = this.pendingTrackCodeSuccessMessage;
    this.pendingTrackCodeAction = null;
    this.pendingTrackCodeSuccessMessage = '';

    if (pendingAction === 'timeline') {
      this.applyTimelineChanges(successMessage || 'Linha do tempo atualizada.', true);
      return;
    }

    if (pendingAction === 'drawer') {
      this.saveDrawer();
      return;
    }
  }

  markAsCompleted() {
    if (!this.selectedPatient?.id) {
      return;
    }

    const stageKey = this.getCurrentPendingTimelineKey();
    if (!stageKey) {
      this.drawerError = '';
      this.drawerActionMessage = 'Todas as etapas já estão concluídas.';
      this.cdr.markForCheck();
      return;
    }

    if (!this.canCompleteTimelineStage(stageKey)) {
      return;
    }

    const completionDate = this.drawerCompleteDate || this.getNowDateTimeInput();
    this.onTimelineStateChange(stageKey, 'completed');
    if (stageKey !== 'result-ready') {
      this.onTimelineDateInput(stageKey, completionDate);
    } else {
      this.drawerModel.dataResultadoPronto = completionDate;
    }

    this.applyTimelineChanges(`${this.getTimelineStageLabel(stageKey)} marcada como concluída.`);
    this.drawerCompleteDate = '';
  }

  getTimelineStageLabel(key: PatientTimelineItem['key']): string {
    if (key === 'stock-left') {
      return 'Etapa 1';
    }
    if (key === 'delivered') {
      return 'Etapa 2';
    }
    if (key === 'collection-in-progress') {
      return 'Etapa 3';
    }
    if (key === 'collection-done') {
      return 'Etapa 4';
    }
    if (key === 'in-hand-br') {
      return 'Etapa 5';
    }
    if (key === 'sent-luminara') {
      return 'Etapa 6';
    }
    return 'Etapa 7';
  }

  getTimelineIcon(key: PatientTimelineItem['key']): string {
    if (key === 'stock-left') {
      return '📦';
    }
    if (key === 'delivered') {
      return '👤';
    }
    if (key === 'collection-in-progress') {
      return '🧪';
    }
    if (key === 'collection-done') {
      return '✅';
    }
    if (key === 'in-hand-br') {
      return 'BR';
    }
    if (key === 'sent-luminara') {
      return '✈️';
    }
    return '📊';
  }

  getTimelineStateLabel(state: PatientTimelineItem['state']): string {
    if (state === 'completed') {
      return 'Concluído';
    }
    if (state === 'overdue') {
      return 'Atrasado';
    }
    if (state === 'current') {
      return 'Em andamento';
    }
    return 'Pendente';
  }

  getInitial(name: string): string {
    return name?.trim().charAt(0).toUpperCase() || 'P';
  }

  formatDate(value?: string): string {
    if (!value) {
      return '—';
    }
    return new Date(value).toLocaleDateString('pt-BR');
  }

  formatDateTime(value?: string): string {
    if (!value) {
      return '—';
    }
    return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  getPatientCreatedDate(patient: NovoPaciente): string | undefined {
    return patient.criadoEm
      ?? patient.createdAt
      ?? patient.criado_em
      ?? patient.dataSaidaEstoque
      ?? patient.dataEntrega
      ?? patient.dataColetaProcesso
      ?? patient.dataColetaRealizada
      ?? patient.dataEmMaoBrasil
      ?? patient.dataEnviadoLuminara
      ?? patient.dataPrevisao;
  }

  getPatientUpdatedDate(patient: NovoPaciente): string | undefined {
    return patient.atualizadoEm
      ?? patient.updatedAt
      ?? patient.atualizado_em
      ?? patient.dataEnviadoLuminara
      ?? patient.dataEmMaoBrasil
      ?? patient.dataColetaRealizada
      ?? patient.dataColetaProcesso
      ?? patient.dataEntrega
      ?? this.getPatientCreatedDate(patient);
  }

  private toDrawerModel(patient: NovoPaciente): DrawerPatientForm {
    const statusKey = getPatientStatusMeta(patient).key;
    return {
      nome: patient.nome,
      telefone: patient.telefone,
      quantidadeKits: patient.quantidadeKits,
      codigoRastreio: patient.codigoRastreio,
      observacoes: patient.observacoes,
      kitEntregueHoje: patient.kitEntregueHoje,
      atrasado: patient.atrasado === true ? 'sim' : patient.atrasado === false ? 'nao' : '',
      dataSaidaEstoque: this.toDateTimeInputValue(patient.dataSaidaEstoque ?? this.getPatientCreatedDate(patient)),
      dataEntrega: this.toDateTimeInputValue(patient.dataEntrega),
      dataPrevisao: patient.dataPrevisao,
      dataColetaProcesso: this.toDateTimeInputValue(patient.dataColetaProcesso),
      dataColetaRealizada: this.toDateTimeInputValue(patient.dataColetaRealizada),
      dataEmMaoBrasil: this.toDateTimeInputValue(patient.dataEmMaoBrasil),
      dataEnviadoLuminara: this.toDateTimeInputValue(patient.dataEnviadoLuminara),
      dataResultadoPronto: statusKey === 'result-ready' ? this.toDateTimeInputValue(this.getPatientUpdatedDate(patient)) : '',
      statusResultado: patient.statusResultado ?? 'Pendente'
    };
  }

  private createDrawerModel(): DrawerPatientForm {
    return {
      nome: '',
      telefone: '',
      quantidadeKits: 1,
      codigoRastreio: '',
      observacoes: '',
      kitEntregueHoje: '',
      atrasado: '',
      dataSaidaEstoque: '',
      dataEntrega: '',
      dataPrevisao: '',
      dataColetaProcesso: '',
      dataColetaRealizada: '',
      dataEmMaoBrasil: '',
      dataEnviadoLuminara: '',
      dataResultadoPronto: '',
      statusResultado: 'Pendente'
    };
  }

  private hasTrackCode(): boolean {
    return !!(this.drawerModel.codigoRastreio && this.drawerModel.codigoRastreio.trim());
  }

  private requestTrackCodePrompt(action: 'drawer' | 'timeline', successMessage = '') {
    this.pendingTrackCodeAction = action;
    this.pendingTrackCodeSuccessMessage = successMessage;
    this.trackCodePromptValue = this.drawerModel.codigoRastreio ?? '';
    this.trackCodePromptError = '';
    this.trackCodePromptVisible = true;
    this.cdr.markForCheck();
  }

  private resolveStatusFromDrawer(): NovoPacienteStatus {
    if (!this.stagePending.resultReady) {
      return 'Resultado pronto';
    }
    if (!this.stagePending.sentLuminara && this.drawerModel.dataEnviadoLuminara) {
      return 'Enviado para Centro de Amostras Luminara';
    }
    if (!this.stagePending.inHandBr && this.drawerModel.dataEmMaoBrasil) {
      return 'Em mão Centro de Amostras Brasil';
    }
    if (!this.stagePending.collectionDone && this.drawerModel.dataColetaRealizada) {
      return 'Coleta realizada';
    }
    if (!this.stagePending.collectionInProgress && this.drawerModel.dataColetaProcesso) {
      return 'Coleta em processo';
    }
    if (!this.stagePending.delivered && this.drawerModel.dataEntrega) {
      return 'Pendente';
    }
    return 'Pendente';
  }

  private syncStagePendingFromModel() {
    this.stagePending.stockLeft = !this.drawerModel.dataSaidaEstoque;
    this.stagePending.delivered = !this.drawerModel.dataEntrega;
    this.stagePending.collectionInProgress = !this.drawerModel.dataColetaProcesso;
    this.stagePending.collectionDone = !this.drawerModel.dataColetaRealizada;
    this.stagePending.inHandBr = !this.drawerModel.dataEmMaoBrasil;
    this.stagePending.sentLuminara = !this.drawerModel.dataEnviadoLuminara;
    this.stagePending.resultReady = (this.drawerModel.statusResultado ?? '').toLowerCase() !== 'resultado pronto';
  }

  private resetStagePending() {
    this.stagePending = {
      stockLeft: false,
      delivered: false,
      collectionInProgress: false,
      collectionDone: false,
      inHandBr: false,
      sentLuminara: false,
      resultReady: false
    };
  }

  private applyStagePendingToModel() {
    if (this.stagePending.stockLeft) {
      this.drawerModel.dataSaidaEstoque = '';
    }
    if (this.stagePending.delivered) {
      this.drawerModel.dataEntrega = '';
    }
    if (this.stagePending.collectionInProgress) {
      this.drawerModel.dataColetaProcesso = '';
    }
    if (this.stagePending.collectionDone) {
      this.drawerModel.dataColetaRealizada = '';
    }
    if (this.stagePending.inHandBr) {
      this.drawerModel.dataEmMaoBrasil = '';
    }
    if (this.stagePending.sentLuminara) {
      this.drawerModel.dataEnviadoLuminara = '';
    }
    if (this.stagePending.resultReady) {
      this.drawerModel.dataResultadoPronto = '';
    }

    this.drawerModel.kitEntregueHoje = this.stagePending.delivered ? 'nao' : 'sim';
  }

  private canCompleteTimelineStage(key: PatientTimelineItem['key']): boolean {
    if (key === 'stock-left') {
      return true;
    }

    if (key === 'delivered' && this.stagePending.stockLeft) {
      this.drawerError = 'Conclua a etapa 1 antes de concluir a etapa 2.';
      this.drawerActionMessage = '';
      this.cdr.markForCheck();
      return false;
    }

    if (key === 'collection-in-progress' && (this.stagePending.stockLeft || this.stagePending.delivered)) {
      this.drawerError = 'Conclua as etapas 1 e 2 antes de concluir a etapa 3.';
      this.drawerActionMessage = '';
      this.cdr.markForCheck();
      return false;
    }

    if (key === 'collection-done' && (this.stagePending.stockLeft || this.stagePending.delivered || this.stagePending.collectionInProgress)) {
      this.drawerError = 'Conclua as etapas anteriores antes de concluir a etapa 4.';
      this.drawerActionMessage = '';
      this.cdr.markForCheck();
      return false;
    }

    if (key === 'in-hand-br' && (this.stagePending.stockLeft || this.stagePending.delivered || this.stagePending.collectionInProgress || this.stagePending.collectionDone)) {
      this.drawerError = 'Conclua as etapas anteriores antes de concluir a etapa 5.';
      this.drawerActionMessage = '';
      this.cdr.markForCheck();
      return false;
    }

    if (key === 'sent-luminara' && (this.stagePending.stockLeft || this.stagePending.delivered || this.stagePending.collectionInProgress || this.stagePending.collectionDone || this.stagePending.inHandBr)) {
      this.drawerError = 'Conclua as etapas anteriores antes de concluir a etapa 6.';
      this.drawerActionMessage = '';
      this.cdr.markForCheck();
      return false;
    }

    if (key === 'result-ready' && (this.stagePending.stockLeft || this.stagePending.delivered || this.stagePending.collectionInProgress || this.stagePending.collectionDone || this.stagePending.inHandBr || this.stagePending.sentLuminara)) {
      this.drawerError = 'Conclua as etapas anteriores antes de concluir a etapa 7.';
      this.drawerActionMessage = '';
      this.cdr.markForCheck();
      return false;
    }

    this.drawerError = '';
    return true;
  }

  private getCurrentPendingTimelineKey(): PatientTimelineItem['key'] | undefined {
    if (this.stagePending.stockLeft) {
      return 'stock-left';
    }
    if (this.stagePending.delivered) {
      return 'delivered';
    }
    if (this.stagePending.collectionInProgress) {
      return 'collection-in-progress';
    }
    if (this.stagePending.collectionDone) {
      return 'collection-done';
    }
    if (this.stagePending.inHandBr) {
      return 'in-hand-br';
    }
    if (this.stagePending.sentLuminara) {
      return 'sent-luminara';
    }
    if (this.stagePending.resultReady) {
      return 'result-ready';
    }
    return undefined;
  }

  private toDateTimeInputValue(value?: string): string {
    if (!value) {
      return '';
    }

    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const hour = String(date.getHours()).padStart(2, '0');
      const minute = String(date.getMinutes()).padStart(2, '0');
      return `${year}-${month}-${day}T${hour}:${minute}`;
    }

    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
      return value.slice(0, 16);
    }

    return '';
  }

  private getNowDateTimeInput(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hour = String(now.getHours()).padStart(2, '0');
    const minute = String(now.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hour}:${minute}`;
  }

  private matchesWorkflowFilters(patient: NovoPaciente): boolean {
    if (this.selectedWorkflowFilters.length === 0) {
      return true;
    }

    return this.selectedWorkflowFilters.includes(getPatientStatusMeta(patient).key);
  }
}
