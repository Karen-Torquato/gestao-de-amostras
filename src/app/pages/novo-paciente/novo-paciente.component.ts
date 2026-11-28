import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NovoPaciente, NovoPacienteInput, NovoPacienteStatus } from '../../models/novo-paciente';
import { Produto } from '../../models/produto';
import { EstoqueService } from '../../services/estoque.service';
import { ModalService } from '../../services/modal.service';
import { NovoPacienteService } from '../../services/novo-paciente.service';
import { ProdutoService } from '../../services/produto.service';
import {
  capitalizeFirst,
  capitalizeWords,
  formatPhone,
  isDateBeforeToday,
  normalizeRastreio,
  onlyDigits
} from '../../shared/formatters';
import { extractApiErrorMessage } from '../../shared/api-error';
import { getPatientPrimaryDate, getPatientSearchValue, getPatientStatusMeta, isDraftPatient } from '../../shared/patient-workflow';

interface NovoPacienteFormErrors {
  nome?: string;
  cpf?: string;
  telefone?: string;
  codigoIdentificacao?: string;
  quantidadeKits?: string;
  kitEntregueHoje?: string;
  dataPrevisao?: string;
  atrasado?: string;
  codigoRastreio?: string;
  pedidoItens?: string;
}

@Component({
  selector: 'app-novo-paciente',
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page-shell">
      <header class="page-header">
        <h1>{{ isEdit ? 'Editar Paciente' : 'Novo Paciente' }}</h1>
      </header>

      <div class="workspace-grid">
        <form class="editor-card" (ngSubmit)="saveActive()">
          <section class="section-card">
            <div class="section-title">Dados do paciente</div>

            <div class="fields-row two-columns">
              <label>
                <span>Nome completo *</span>
                <input name="nome" [ngModel]="model.nome" (ngModelChange)="onNomeInput($event)" [class.input-error]="errors.nome" placeholder="Nome do paciente" />
              </label>

              <label>
                <span>Telefone *</span>
                <input
                  name="telefone"
                  [value]="formatPhone(model.telefone)"
                  (input)="onTelefoneInput(phoneInput.value)"
                  [class.input-error]="errors.telefone"
                  placeholder="(00) 00000-0000"
                  maxlength="15"
                  #phoneInput
                />
              </label>
            </div>

            <div class="fields-row three-columns">
              <label>
                <span>CPF *</span>
                <input name="cpf" [ngModel]="model.cpf" (ngModelChange)="onCpfInput($event)" [class.input-error]="errors.cpf" placeholder="000.000.000-00" maxlength="14" />
              </label>

              <label>
                <span>E-mail</span>
                <input name="email" [(ngModel)]="model.email" placeholder="nome@example.invalid" />
              </label>

              <label>
                <span>Endereço</span>
                <input name="endereco" [(ngModel)]="model.endereco" placeholder="Rua, número, bairro" />
              </label>
            </div>

            @if (errors.nome || errors.telefone || errors.cpf) {
              <div class="errors-inline">
                @if (errors.nome) {
                  <p class="error">{{ errors.nome }}</p>
                }
                @if (errors.telefone) {
                  <p class="error">{{ errors.telefone }}</p>
                }
                @if (errors.cpf) {
                  <p class="error">{{ errors.cpf }}</p>
                }
              </div>
            }

            <label>
              <span>Observações</span>
              <textarea name="observacoes" [ngModel]="model.observacoes" (ngModelChange)="onObservacaoInput($event)" rows="3" placeholder="Informações adicionais..."></textarea>
            </label>
          </section>

          <section class="section-card">
            <div class="section-title">Produtos do pedido</div>

            @if (produtos.length > 0) {
              <div class="pedido-itens">
                @for (item of pedidoItens; track $index) {
                  <div class="pedido-item-row">
                    <label>
                      <span>Produto</span>
                      <select [(ngModel)]="item.produtoId" [name]="'produto-' + $index" (ngModelChange)="recalcularQuantidade()" [class.input-error]="errors.pedidoItens">
                        <option [ngValue]="null">Selecione...</option>
                        @for (produto of produtos; track produto.id) {
                          <option [ngValue]="produto.id">{{ produto.nome }} ({{ produto.estoqueAtual }} un.)</option>
                        }
                      </select>
                    </label>
                    <label>
                      <span>Quantidade</span>
                      <input type="number" min="1" [(ngModel)]="item.quantidade" [name]="'quantidade-' + $index" (ngModelChange)="recalcularQuantidade()" [class.input-error]="errors.pedidoItens" />
                    </label>
                    <button type="button" class="ghost" (click)="removePedidoItem($index)">Remover</button>
                  </div>
                }
                <button type="button" class="secondary" [class.input-error]="errors.pedidoItens && pedidoItens.length === 0" (click)="addPedidoItem()">+ Adicionar produto</button>
                @if (errors.pedidoItens) {
                  <p class="error">{{ errors.pedidoItens }}</p>
                }
              </div>
            }
          </section>

          <section class="section-card">
            <div class="section-title">Kit genético</div>

            <div class="fields-row two-columns">
              <label>
                <span>Quantidade de Kits *</span>
                <input name="quantidadeKits" type="number" [(ngModel)]="model.quantidadeKits" min="1" [disabled]="pedidoItens.length > 0" [class.input-error]="errors.quantidadeKits" />
              </label>

              <label>
                <span>Código de Rastreio</span>
                <input
                  name="codigoRastreio"
                  [value]="model.codigoRastreio"
                  (input)="onRastreioInput(trackInput.value)"
                  [class.input-error]="errors.codigoRastreio"
                  maxlength="13"
                  placeholder="Ex: AA123456789BR"
                  #trackInput
                />
              </label>
            </div>

            <div class="fields-row two-columns">
              <label>
                <span>Código de identificação *</span>
                <input name="codigoIdentificacao" [(ngModel)]="model.codigoIdentificacao" [class.input-error]="errors.codigoIdentificacao" placeholder="Informado manualmente" />
              </label>
            </div>

            @if (errors.codigoIdentificacao) {
              <div class="errors-inline">
                <p class="error">{{ errors.codigoIdentificacao }}</p>
              </div>
            }

            @if (errors.quantidadeKits || errors.codigoRastreio) {
              <div class="errors-inline">
                @if (errors.quantidadeKits) {
                  <p class="error">{{ errors.quantidadeKits }}</p>
                }
                @if (errors.codigoRastreio) {
                  <p class="error">{{ errors.codigoRastreio }}</p>
                }
              </div>
            }
          </section>

          <section class="section-card">
            <div class="section-title">Entrega do kit</div>

            <div class="delivery-question" [class.field-error-label]="errors.kitEntregueHoje">O kit foi entregue hoje? *</div>
            <div class="radio-row">
              <label class="radio-option">
                <input type="radio" name="kitEntregueHoje" value="sim" [(ngModel)]="model.kitEntregueHoje" (change)="onKitEntregueChange()" [class.input-error]="errors.kitEntregueHoje" />
                <span>Sim</span>
              </label>
              <label class="radio-option">
                <input type="radio" name="kitEntregueHoje" value="nao" [(ngModel)]="model.kitEntregueHoje" (change)="onKitEntregueChange()" [class.input-error]="errors.kitEntregueHoje" />
                <span>Não</span>
              </label>
            </div>

            @if (errors.kitEntregueHoje) {
              <p class="error">{{ errors.kitEntregueHoje }}</p>
            }

            @if (model.kitEntregueHoje === 'nao') {
              <div class="fields-row two-columns compact-gap">
                <label>
                  <span>Data prevista *</span>
                  <input name="dataPrevisao" type="date" [(ngModel)]="model.dataPrevisao" (change)="onDataPrevisaoChange()" [class.input-error]="errors.dataPrevisao" />
                </label>

                @if (showAtrasadoField) {
                  <label>
                    <span>Atrasado *</span>
                    <select name="atrasado" [(ngModel)]="model.atrasado" [class.input-error]="errors.atrasado">
                      <option [ngValue]="undefined">Selecione</option>
                      <option [ngValue]="false">Não</option>
                      <option [ngValue]="true">Sim</option>
                    </select>
                  </label>
                }
              </div>

              @if (errors.dataPrevisao || errors.atrasado) {
                <div class="errors-inline">
                  @if (errors.dataPrevisao) {
                    <p class="error">{{ errors.dataPrevisao }}</p>
                  }
                  @if (errors.atrasado) {
                    <p class="error">{{ errors.atrasado }}</p>
                  }
                </div>
              }
            }
          </section>

          <div class="form-footer">
            <div class="feedback-group">
              @if (actionMessage) {
                <p class="feedback success">{{ actionMessage }}</p>
              }
              @if (actionError) {
                <p class="feedback error">{{ actionError }}</p>
              }
            </div>

            <div class="actions-row">
              <button type="button" class="secondary" (click)="cancelEdit()">Cancelar</button>
              <button type="button" class="ghost" (click)="saveDraft()" [disabled]="saving">Salvar para depois</button>
              <button type="submit" class="primary" [disabled]="saving">{{ saving ? 'Salvando...' : 'Salvar Paciente' }}</button>
            </div>
          </div>
        </form>

        <aside class="sidebar-column">
          <section class="side-card">
            <div class="side-heading">
              <span>Rascunhos</span>
              <strong>{{ savedDrafts.length }}</strong>
            </div>

            <div class="list-summary">
              @if (filteredDrafts.length > 0) {
                <p>{{ filteredDrafts.length }} rascunho(s) salvo(s).</p>
                <button type="button" class="open-list-button" (click)="openDraftsModal()">Ver lista</button>
              } @else {
                <div class="empty-box">Nenhum rascunho salvo.</div>
              }
            </div>
          </section>

          <section class="side-card patients-card">
            <div class="side-heading">
              <span>Pacientes</span>
              <strong>{{ activePatients.length }}</strong>
            </div>

            <div class="list-summary">
              @if (activePatients.length > 0) {
                <p>{{ activePatients.length }} paciente(s) cadastrado(s).</p>
                <button type="button" class="open-list-button" (click)="openPatientsModal()">Ver lista</button>
              } @else {
                <div class="empty-box">Nenhum paciente encontrado.</div>
              }
            </div>
          </section>
        </aside>
      </div>

      @if (draftsModalVisible) {
        <div class="result-overlay" (click)="closeDraftsModal()">
          <section class="list-dialog" role="dialog" aria-modal="true" aria-label="Lista de rascunhos" (click)="$event.stopPropagation()">
            <div class="list-dialog-head">
              <h2>Rascunhos</h2>
              <button type="button" class="icon-close" (click)="closeDraftsModal()">×</button>
            </div>

            <div class="stack-list drafts-scroll modal-scroll">
              @for (draft of filteredDrafts; track draft.id ?? draft.codigoIdentificacao ?? draft.nome) {
                <button
                  type="button"
                  class="stack-item"
                  [class.is-active]="isCurrentRecord(draft)"
                  (click)="selectDraftFromModal(draft)"
                >
                  <div>
                    <strong>{{ draft.nome || 'Sem nome' }}</strong>
                    <small>Cadastrado: {{ formatDateTime(draft.criadoEm) || 'Sem data' }}</small>
                    <small>Atualizado: {{ formatDateTime(draft.atualizadoEm ?? draft.criadoEm) || 'Sem data' }}</small>
                    @if (isCurrentRecord(draft)) {
                      <span class="editing-pill">Em edição</span>
                    }
                  </div>
                  <span class="chevron">›</span>
                </button>
              }

              @if (filteredDrafts.length === 0) {
                <div class="empty-box">Nenhum rascunho salvo.</div>
              }
            </div>
          </section>
        </div>
      }

      @if (patientsModalVisible) {
        <div class="result-overlay" (click)="closePatientsModal()">
          <section class="list-dialog" role="dialog" aria-modal="true" aria-label="Lista de pacientes" (click)="$event.stopPropagation()">
            <div class="list-dialog-head">
              <h2>Pacientes</h2>
              <button type="button" class="icon-close" (click)="closePatientsModal()">×</button>
            </div>

            <label class="search-box modal-search">
              <span class="search-icon">⌕</span>
              <input name="patientsSearchModal" [(ngModel)]="patientsSearch" placeholder="Nome ou código" />
            </label>

            <div class="stack-list scrollable modal-scroll">
              @for (patient of filteredPatients; track patient.id ?? patient.codigoIdentificacao ?? patient.nome) {
                <button
                  type="button"
                  class="patient-item"
                  [class.is-active]="isCurrentRecord(patient)"
                  (click)="selectPatientFromModal(patient)"
                >
                  <div class="patient-copy">
                    <strong>{{ patient.nome }}</strong>
                    <small>{{ patient.codigoIdentificacao || 'Sem código' }}</small>
                    <small>Cadastrado: {{ formatDateTime(patient.criadoEm) || 'Sem data' }}</small>
                    <small>Atualizado: {{ formatDateTime(patient.atualizadoEm ?? patient.criadoEm) || 'Sem data' }}</small>
                    <span class="status-badge" [class]="'status-badge tone-' + getStatusMeta(patient).tone">{{ getStatusMeta(patient).label }}</span>
                    @if (isCurrentRecord(patient)) {
                      <span class="editing-pill">Em edição</span>
                    }
                  </div>
                  <span class="chevron">›</span>
                </button>
              }

              @if (filteredPatients.length === 0) {
                <div class="empty-box">Nenhum paciente encontrado.</div>
              }
            </div>
          </section>
        </div>
      }

      @if (codigoFinalizadoVisible) {
        <div class="result-overlay" (click)="closeCodigoFinalizadoPopup()">
          <section class="result-dialog" role="dialog" aria-modal="true" aria-label="Cadastro finalizado" (click)="$event.stopPropagation()">
            <h2>Cadastro finalizado</h2>
            <p>{{ codigoFinalizadoMensagem }}</p>
            <div class="result-actions">
              <button type="button" class="primary" (click)="closeCodigoFinalizadoPopup()">Fechar</button>
            </div>
          </section>
        </div>
      }
    </section>
  `,
  styles: [
    `
      .page-shell {
        max-width: 1180px;
        margin: 0 auto;
        padding: 0.75rem 0.2rem 1.6rem;
        position: relative;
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

      .workspace-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.6fr) 300px;
        gap: 1rem;
        align-items: start;
      }

      .editor-card,
      .side-card {
        background: rgba(255, 255, 255, 0.94);
        border: 1px solid #aebfd3;
        border-radius: 1rem;
        box-shadow: 0 10px 24px rgba(23, 56, 111, 0.08);
      }

      .editor-card {
        padding: 1.35rem;
        display: grid;
        gap: 1rem;
      }

      .section-card {
        display: grid;
        gap: 0.85rem;
      }

      .section-title,
      .side-heading {
        text-transform: uppercase;
        letter-spacing: 0.12em;
        font-size: 0.92rem;
        color: #304d73;
        font-weight: 800;
      }

      .fields-row {
        display: grid;
        gap: 1rem;
      }

      .three-columns {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }

      .pedido-itens {
        display: grid;
        gap: 0.75rem;
      }

      .pedido-item-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 0.6fr) auto;
        gap: 0.7rem;
        align-items: end;
      }

      .pedido-item-row button.ghost {
        height: fit-content;
      }

      .two-columns {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .compact-gap {
        gap: 0.85rem;
      }

      label {
        display: grid;
        gap: 0.42rem;
      }

      label span,
      .delivery-question {
        font-size: 0.95rem;
        font-weight: 700;
        color: #102f63;
      }

      input,
      select,
      textarea {
        width: 100%;
        border: 1px solid #aebfd3;
        border-radius: 0.72rem;
        background: #fff;
        padding: 0.72rem 0.82rem;
        color: #172f57;
        transition: border-color 0.18s ease, box-shadow 0.18s ease;
      }

      input:focus,
      select:focus,
      textarea:focus {
        outline: none;
        border-color: #3f76d8;
        box-shadow: 0 0 0 3px rgba(63, 118, 216, 0.12);
      }

      input.input-error,
      select.input-error,
      textarea.input-error,
      button.input-error {
        border-color: #bf2f37;
        box-shadow: 0 0 0 3px rgba(191, 47, 55, 0.12);
      }

      .field-error-label {
        color: #bf2f37;
      }

      input:disabled {
        background: #f7f8fb;
        color: #758097;
      }

      textarea {
        resize: vertical;
        min-height: 92px;
      }

      .inline-note,
      .feedback,
      .error,
      .empty-box,
      .stack-item small,
      .patient-copy small {
        margin: 0;
        font-size: 0.88rem;
      }

      .inline-note {
        color: #8f6a11;
      }

      .error {
        color: #bf2f37;
      }

      .errors-inline {
        display: grid;
        gap: 0.35rem;
      }

      .radio-row {
        display: flex;
        gap: 1.5rem;
      }

      .radio-option {
        display: inline-flex;
        align-items: center;
        gap: 0.45rem;
        cursor: pointer;
      }

      .radio-option input {
        width: 1rem;
        height: 1rem;
        margin: 0;
        padding: 0;
      }

      .form-footer {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 1rem;
        padding-top: 1rem;
      }

      .feedback-group {
        display: grid;
        gap: 0.35rem;
      }

      .feedback.success {
        color: #1d7d3d;
      }

      .actions-row {
        display: flex;
        justify-content: flex-end;
        gap: 0.75rem;
        flex-wrap: wrap;
      }

      .primary,
      .secondary,
      .ghost {
        border-radius: 0.72rem;
        padding: 0.74rem 1rem;
        font-weight: 700;
        border: 1px solid transparent;
      }

      .primary {
        background: #0c4fb0;
        color: white;
      }

      .secondary {
        background: #fff;
        color: #37445c;
        border-color: #e1e7f0;
      }

      .ghost {
        background: #f7fbff;
        color: #103f8d;
        border-color: #d7e4fb;
      }

      .primary[disabled],
      .ghost[disabled] {
        opacity: 0.7;
        cursor: not-allowed;
      }

      .sidebar-column {
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        gap: 1rem;
        position: sticky;
        top: 5.3rem;
        max-height: calc(100vh - 6rem);
        align-self: start;
      }

      .side-card {
        padding: 0.9rem;
        display: flex;
        flex-direction: column;
        min-height: 0;
      }

      .list-summary {
        display: grid;
        gap: 0.7rem;
      }

      .list-summary p {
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

      .side-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 0.9rem;
      }

      .side-heading strong {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 1.35rem;
        height: 1.35rem;
        padding: 0 0.4rem;
        border-radius: 999px;
        background: #b3202e;
        color: white;
        font-size: 0.72rem;
      }

      .search-box {
        position: relative;
        margin-bottom: 0.85rem;
      }

      .search-icon {
        position: absolute;
        left: 0.8rem;
        top: 50%;
        transform: translateY(-50%);
        color: #5d80bf;
      }

      .search-box input {
        padding-left: 2.1rem;
      }

      .stack-list {
        display: grid;
        gap: 0.7rem;
        min-height: 0;
      }

      .scrollable {
        max-height: none;
        min-height: 0;
        overflow: auto;
        padding-right: 0.2rem;
      }

      .drafts-scroll {
        max-height: 230px;
        overflow: auto;
        padding-right: 0.2rem;
      }

      .patients-card {
        min-height: 0;
      }

      .stack-item,
      .patient-item {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
        padding: 0.95rem 0.9rem;
        border-radius: 0.85rem;
        border: 1px solid #edf0f6;
        background: white;
        text-align: left;
        transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
      }

      .stack-item:hover,
      .patient-item:hover {
        border-color: #d7e2f3;
        box-shadow: 0 8px 14px rgba(22, 41, 74, 0.08);
      }

      .stack-item.is-active,
      .patient-item.is-active {
        border-color: #3f76d8;
        background: linear-gradient(180deg, #ffffff, #f3f8ff);
        box-shadow: 0 10px 16px rgba(29, 80, 167, 0.12);
      }

      .patient-copy {
        display: grid;
        gap: 0.3rem;
      }

      .stack-item strong,
      .patient-copy strong {
        color: #1d2638;
      }

      .stack-item small,
      .patient-copy small {
        color: #79859d;
      }

      .status-badge {
        display: inline-flex;
        align-items: center;
        width: fit-content;
        padding: 0.22rem 0.55rem;
        border-radius: 999px;
        font-size: 0.76rem;
        font-weight: 700;
      }

      .editing-pill {
        display: inline-flex;
        width: fit-content;
        align-items: center;
        border-radius: 999px;
        padding: 0.14rem 0.5rem;
        background: #e7f2ff;
        color: #1153b4;
        font-size: 0.74rem;
        font-weight: 700;
      }

      .tone-draft {
        background: transparent;
        color: #54627a;
        border: 1px solid #d2d9e5;
      }

      .tone-neutral {
        background: transparent;
        color: #54627a;
        border: 1px solid #d2d9e5;
      }

      .tone-info {
        background: #fff2d6;
        color: #8e6208;
        border: 1px solid #f2d79a;
      }

      .tone-warning {
        background: #fff2d6;
        color: #8e6208;
        border: 1px solid #f2d79a;
      }

      .tone-success {
        background: #e7f6ea;
        color: #1f7a38;
        border: 1px solid #bde4c7;
      }

      .tone-danger {
        background: #ffe8e8;
        color: #ad2d2d;
        border: 1px solid #f1b6b6;
      }

      .chevron {
        color: #9ca6b8;
        font-size: 1.15rem;
      }

      .empty-box {
        padding: 1rem;
        border: 1px dashed #d8dfeb;
        border-radius: 0.85rem;
        color: #768198;
        background: #fbfcfe;
      }

      .result-overlay {
        position: fixed;
        inset: 0;
        background: rgba(17, 24, 39, 0.45);
        display: grid;
        place-items: center;
        padding: 1rem;
        z-index: 50;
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

      .modal-search {
        margin-bottom: 0;
      }

      .modal-scroll {
        max-height: min(64vh, 620px);
      }

      .result-dialog h2 {
        margin: 0;
        font-size: 1.4rem;
      }

      .result-dialog p {
        margin: 0;
        color: #25324a;
        line-height: 1.5;
      }

      .result-actions {
        display: flex;
        justify-content: flex-end;
      }

      @media (max-width: 1120px) {
        .workspace-grid {
          grid-template-columns: 1fr;
        }

        .sidebar-column {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          grid-template-rows: none;
          position: static;
          max-height: none;
        }

        .drafts-scroll,
        .scrollable {
          max-height: 360px;
        }
      }

      @media (max-width: 760px) {
        .page-shell {
          padding: 0.4rem 0 1.4rem;
        }

        .editor-card {
          padding: 1rem;
        }

        .two-columns,
        .three-columns,
        .sidebar-column {
          grid-template-columns: 1fr;
        }

        .form-footer {
          align-items: stretch;
          flex-direction: column;
        }

        .actions-row {
          width: 100%;
        }

        .actions-row button {
          flex: 1;
        }
      }
    `
  ]
})
export class NovoPacienteComponent implements OnInit {
  model: NovoPacienteInput = this.createEmptyModel();
  errors: NovoPacienteFormErrors = {};
  isEdit = false;
  pacienteId?: number;
  showAtrasadoField = false;
  codigoFinalizadoVisible = false;
  codigoFinalizadoMensagem = '';
  draftsModalVisible = false;
  patientsModalVisible = false;
  savedDrafts: NovoPaciente[] = [];
  activePatients: NovoPaciente[] = [];
  saving = false;
  actionMessage = '';
  actionError = '';
  patientsSearch = '';
  produtos: Produto[] = [];
  pedidoItens: { produtoId: number | null; quantidade: number }[] = [];

  readonly formatPhone = formatPhone;

  constructor(
    private readonly novoPacienteService: NovoPacienteService,
    private readonly estoqueService: EstoqueService,
    private readonly produtoService: ProdutoService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly modalService: ModalService,
    private readonly cdr: ChangeDetectorRef,
    private readonly elementRef: ElementRef<HTMLElement>,
    private readonly destroyRef: DestroyRef
  ) {}

  ngOnInit() {
    this.produtoService.produtos$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((items) => {
      this.produtos = items;
      this.cdr.markForCheck();
    });
    this.produtoService.loadAll().subscribe({
      error: (error) => {
        this.actionError = extractApiErrorMessage(error, 'Não foi possível carregar os produtos.');
        this.cdr.markForCheck();
      }
    });

    this.novoPacienteService.registros$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((items) => {
      this.savedDrafts = items.filter((patient) => isDraftPatient(patient));
      this.activePatients = items.filter((patient) => !isDraftPatient(patient));
      this.cdr.markForCheck();
    });

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const rawId = params.get('id');
      if (!rawId) {
        if (this.isEdit && !this.saving) {
          this.resetEditor();
        }
        return;
      }

      const id = Number(rawId);
      if (!id || Number.isNaN(id) || id <= 0) {
        return;
      }

      this.pacienteId = id;
      this.isEdit = true;
      this.novoPacienteService.getById(id).subscribe({
        next: (paciente) => this.loadPatientIntoForm(paciente, paciente.statusResultado ?? 'Pendente'),
        error: (error) => {
          this.actionError = extractApiErrorMessage(error, 'Não foi possível carregar o paciente.');
          this.cdr.markForCheck();
        }
      });
    });

    this.loadPatients();
  }

  get filteredDrafts(): NovoPaciente[] {
    return this.sortByRecent(this.savedDrafts);
  }

  get filteredPatients(): NovoPaciente[] {
    return this.filterPatients(this.activePatients);
  }

  onNomeInput(value = this.model.nome) {
    this.model.nome = capitalizeWords(value);
  }

  onCpfInput(value: string) {
    this.model.cpf = onlyDigits(value).slice(0, 11);
  }

  onObservacaoInput(value = this.model.observacoes) {
    this.model.observacoes = capitalizeFirst(value);
  }

  onTelefoneInput(value: string) {
    this.model.telefone = onlyDigits(value);
  }

  onRastreioInput(value: string) {
    this.model.codigoRastreio = normalizeRastreio(value);
  }

  onKitEntregueChange() {
    if (this.model.kitEntregueHoje === 'sim') {
      this.model.dataPrevisao = '';
      this.model.atrasado = undefined;
      this.showAtrasadoField = false;
    }
    this.errors.dataPrevisao = undefined;
    this.errors.atrasado = undefined;
  }

  onDataPrevisaoChange() {
    this.checkShowAtrasadoField();
  }

  checkShowAtrasadoField() {
    this.showAtrasadoField = this.model.kitEntregueHoje === 'nao' && !!this.model.dataPrevisao && isDateBeforeToday(this.model.dataPrevisao);
    if (!this.showAtrasadoField) {
      this.model.atrasado = undefined;
    }
  }

  loadDraft(draft: NovoPaciente) {
    if (draft.id) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { id: draft.id },
        queryParamsHandling: 'merge'
      });
      return;
    }

    this.pacienteId = draft.id;
    this.isEdit = true;
    this.loadPatientIntoForm(draft, 'Rascunho');
  }

  openPatient(patient: NovoPaciente) {
    if (!patient.id) {
      this.loadPatientIntoForm(patient, patient.statusResultado ?? 'Pendente');
      return;
    }

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { id: patient.id },
      queryParamsHandling: 'merge'
    });
  }

  openDraftsModal() {
    this.draftsModalVisible = true;
  }

  closeDraftsModal() {
    this.draftsModalVisible = false;
    this.cdr.markForCheck();
  }

  openPatientsModal() {
    this.patientsModalVisible = true;
  }

  closePatientsModal() {
    this.patientsModalVisible = false;
    this.cdr.markForCheck();
  }

  selectDraftFromModal(draft: NovoPaciente) {
    this.loadDraft(draft);
    this.closeDraftsModal();
  }

  selectPatientFromModal(patient: NovoPaciente) {
    this.openPatient(patient);
    this.closePatientsModal();
  }

  formatDateTime(date?: string): string {
    if (!date) {
      return '';
    }
    return new Date(date).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  getStatusMeta(patient: NovoPaciente) {
    return getPatientStatusMeta(patient);
  }

  isCurrentRecord(patient: NovoPaciente): boolean {
    return !!this.isEdit && !!this.pacienteId && patient.id === this.pacienteId;
  }

  cancelEdit() {
    this.resetEditor();
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { id: null },
      queryParamsHandling: 'merge'
    });
  }

  saveDraft() {
    this.errors = {};
    this.actionMessage = '';
    this.actionError = '';
    if (this.pedidoItens.some((item) => item.produtoId == null || !Number.isSafeInteger(item.quantidade) || item.quantidade < 1)) {
      this.actionError = 'Preencha ou remova os itens incompletos antes de salvar o rascunho.';
      return;
    }
    this.saving = true;

    const payload: NovoPacienteInput = {
      ...this.model,
      itensPedido: this.pedidoItens
        .filter((item): item is { produtoId: number; quantidade: number } => item.produtoId != null && Number.isSafeInteger(item.quantidade) && item.quantidade > 0),
      statusResultado: 'Rascunho'
    };

    const operation = this.isEdit && this.pacienteId
      ? this.novoPacienteService.update(this.pacienteId, payload)
      : this.novoPacienteService.create(payload);

    operation.subscribe({
      next: (saved) => {
        this.saving = false;
        this.pacienteId = saved.id;
        this.isEdit = saved.id != null;
        this.actionMessage = 'Rascunho salvo com sucesso.';
        this.actionError = '';
        this.loadPatients();
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.saving = false;
        this.actionError = extractApiErrorMessage(error, 'Não foi possível salvar o rascunho.');
        this.actionMessage = '';
        this.cdr.markForCheck();
      }
    });
  }

  addPedidoItem() {
    this.pedidoItens = [...this.pedidoItens, { produtoId: null, quantidade: 1 }];
  }

  removePedidoItem(index: number) {
    this.pedidoItens = this.pedidoItens.filter((_, i) => i !== index);
    this.recalcularQuantidade();
  }

  recalcularQuantidade() {
    const validos = this.pedidoItens.filter((item) => item.produtoId && item.quantidade > 0);

    if (validos.length > 0) {
      this.model.quantidadeKits = validos.reduce((total, item) => total + item.quantidade, 0);
    } else {
      this.model.quantidadeKits = 1;
    }

    this.cdr.markForCheck();
  }

  saveActive() {
    this.errors = {};
    this.actionMessage = '';
    this.actionError = '';

    if (!this.validateActive()) {
      this.actionError = 'Revise os campos obrigatórios antes de salvar.';
      this.cdr.markForCheck();
      queueMicrotask(() => this.focusFirstInvalidField());
      return;
    }

    const itensValidos = this.pedidoItens
      .filter((item) => item.produtoId && item.quantidade > 0)
      .map((item) => ({ produtoId: item.produtoId as number, quantidade: item.quantidade }));

    this.saving = true;
    const payload: NovoPacienteInput = {
      ...this.model,
      itensPedido: itensValidos.length > 0 ? itensValidos : undefined,
      statusResultado: this.resolveStatusForSave()
    };

    this.modalService.confirm('Deseja salvar o paciente e atualizar o fluxo?').then((confirmed) => {
      if (!confirmed) {
        this.saving = false;
        this.cdr.markForCheck();
        return;
      }

      const operation = this.isEdit && this.pacienteId
        ? this.novoPacienteService.update(this.pacienteId, payload)
        : this.novoPacienteService.create(payload);

      operation.subscribe({
        next: (saved) => {
          this.saving = false;
          this.actionMessage = 'Paciente salvo com sucesso.';
          this.actionError = '';
          this.loadPatients();
          this.produtoService.loadAll().subscribe({
            error: (error) => {
              this.actionError = extractApiErrorMessage(error, 'Paciente salvo, mas não foi possível atualizar os produtos.');
              this.cdr.markForCheck();
            }
          });
          this.estoqueService.refreshAfterPatientChange().subscribe({
            error: (error) => {
              this.actionError = extractApiErrorMessage(error, 'Paciente salvo, mas não foi possível atualizar o estoque.');
              this.cdr.markForCheck();
            }
          });
          if (!this.isEdit) {
            this.model = this.createEmptyModel();
            this.pedidoItens = [];
          }
          this.showCodigoFinalizadoPopup(saved);
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.saving = false;
          this.actionError = extractApiErrorMessage(error, 'Não foi possível salvar o paciente.');
          this.actionMessage = '';
          this.cdr.markForCheck();
        }
      });
    });
  }

  private validateActive(): boolean {
    let valid = true;

    if (!this.model.nome?.trim()) {
      this.errors.nome = 'Nome é obrigatório.';
      valid = false;
    }

    const cpfDigits = onlyDigits(this.model.cpf);
    if (!cpfDigits || cpfDigits.length !== 11) {
      this.errors.cpf = 'CPF é obrigatório e deve ter 11 dígitos.';
      valid = false;
    }

    const telDigits = onlyDigits(this.model.telefone);
    if (!telDigits || (telDigits.length !== 10 && telDigits.length !== 11)) {
      this.errors.telefone = 'Telefone deve ter 10 ou 11 dígitos.';
      valid = false;
    }

    if (!this.model.codigoIdentificacao?.trim()) {
      this.errors.codigoIdentificacao = 'Código de identificação é obrigatório.';
      valid = false;
    }

    if (!this.model.quantidadeKits || this.model.quantidadeKits < 1) {
      this.errors.quantidadeKits = 'Quantidade de kits deve ser no mínimo 1.';
      valid = false;
    }

    if (this.pedidoItens.length === 0) {
      this.errors.pedidoItens = 'Adicione ao menos um produto ao pedido.';
      valid = false;
    } else {
      const algumIncompleto = this.pedidoItens.some((item) => !item.produtoId || !Number.isSafeInteger(item.quantidade) || item.quantidade < 1);
      if (algumIncompleto) {
        this.errors.pedidoItens = 'Selecione o produto e a quantidade em todas as linhas do pedido.';
        valid = false;
      }
    }

    if (!this.model.kitEntregueHoje) {
      this.errors.kitEntregueHoje = 'Selecione se o kit foi entregue hoje.';
      valid = false;
    }

    if (this.model.kitEntregueHoje === 'nao') {
      if (!this.model.dataPrevisao) {
        this.errors.dataPrevisao = 'Data prevista é obrigatória.';
        valid = false;
      } else if (isDateBeforeToday(this.model.dataPrevisao) && this.model.atrasado === undefined) {
        this.errors.atrasado = 'Informe se o caso está atrasado.';
        valid = false;
      }
    }

    if (this.model.codigoRastreio && !/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(this.model.codigoRastreio)) {
      this.errors.codigoRastreio = 'Formato inválido. Use AA123456789BR.';
      valid = false;
    }

    return valid;
  }

  private loadPatients() {
    this.novoPacienteService.loadAll().subscribe({
      error: (error) => {
        this.actionError = extractApiErrorMessage(error, 'Não foi possível carregar os pacientes.');
        this.cdr.markForCheck();
      }
    });
  }

  private focusFirstInvalidField() {
    const firstInvalid = this.elementRef.nativeElement.querySelector<HTMLElement>(
      '.input-error:not([disabled])'
    );
    firstInvalid?.focus();
  }

  private createEmptyModel(): NovoPacienteInput {
    return {
      nome: '',
      cpf: '',
      telefone: '',
      email: '',
      endereco: '',
      observacoes: '',
      quantidadeKits: 1,
      kitEntregueHoje: '',
      dataPrevisao: '',
      atrasado: undefined,
      codigoRastreio: '',
      codigoIdentificacao: '',
      statusResultado: 'Pendente'
    };
  }

  private filterPatients(items: NovoPaciente[]): NovoPaciente[] {
    const query = this.patientsSearch.trim().toLowerCase();
    if (!query) {
      return this.sortByRecent(items);
    }

    return items
      .filter((patient) => getPatientSearchValue(patient).toLowerCase().includes(query))
      .sort((a, b) => (getPatientPrimaryDate(b) ?? '').localeCompare(getPatientPrimaryDate(a) ?? ''));
  }

  private sortByRecent(items: NovoPaciente[]): NovoPaciente[] {
    return [...items].sort((a, b) => (getPatientPrimaryDate(b) ?? '').localeCompare(getPatientPrimaryDate(a) ?? ''));
  }

  private loadPatientIntoForm(patient: NovoPaciente, fallbackStatus: NovoPacienteStatus) {
    this.pedidoItens = (patient.itensPedido ?? []).map((item) => ({ ...item }));
    this.model = {
      nome: patient.nome,
      cpf: patient.cpf,
      telefone: patient.telefone,
      email: patient.email,
      endereco: patient.endereco,
      observacoes: patient.observacoes,
      quantidadeKits: patient.quantidadeKits || 1,
      kitEntregueHoje: patient.kitEntregueHoje ?? '',
      dataPrevisao: patient.dataPrevisao,
      atrasado: patient.atrasado,
      codigoRastreio: patient.codigoRastreio,
      codigoIdentificacao: patient.codigoIdentificacao,
      statusResultado: patient.statusResultado ?? fallbackStatus
    };
    this.pacienteId = patient.id;
    this.isEdit = true;
    this.checkShowAtrasadoField();
    this.actionMessage = '';
    this.actionError = '';
    this.cdr.markForCheck();
  }

  private resetEditor() {
    this.model = this.createEmptyModel();
    this.pedidoItens = [];
    this.errors = {};
    this.pacienteId = undefined;
    this.isEdit = false;
    this.showAtrasadoField = false;
    this.actionMessage = '';
    this.actionError = '';
    this.cdr.markForCheck();
  }

  private resolveStatusForSave(): NovoPacienteStatus {
    const currentStatus = this.model.statusResultado;
    if (
      currentStatus === 'Coleta realizada' ||
      currentStatus === 'Em mão Centro de Amostras Brasil' ||
      currentStatus === 'Enviado para Centro de Amostras Luminara' ||
      currentStatus === 'Resultado pronto'
    ) {
      return currentStatus;
    }

    if (this.model.kitEntregueHoje === 'sim') {
      return 'Coleta em processo';
    }

    return 'Pendente';
  }

  private showCodigoFinalizadoPopup(saved: NovoPaciente) {
    if (saved.statusResultado === 'Rascunho' || !saved.codigoIdentificacao) {
      return;
    }

    this.codigoFinalizadoMensagem = `Cadastro concluído. Código de identificação: ${saved.codigoIdentificacao}`;
    this.codigoFinalizadoVisible = true;
  }

  closeCodigoFinalizadoPopup() {
    this.codigoFinalizadoVisible = false;
    this.codigoFinalizadoMensagem = '';
    this.cdr.markForCheck();
  }
}
