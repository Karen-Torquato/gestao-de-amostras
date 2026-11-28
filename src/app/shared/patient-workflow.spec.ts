import { describe, expect, it } from 'vitest';
import { NovoPaciente } from '../models/novo-paciente';
import {
  buildPatientTimeline,
  countPatientsByWorkflow,
  getPatientPrimaryDate,
  getPatientSearchValue,
  getPatientStatusMeta,
  getPatientWorkflowKey,
  isDraftPatient
} from './patient-workflow';

describe('patient workflow', () => {
  it.each([
    [{ nome: 'Rascunho', statusResultado: ' Rascunho ' }, 'draft'],
    [{ nome: 'Saída' }, 'stock-left'],
    [{ nome: 'Entrega', dataSaidaEstoque: '2026-09-01' }, 'delivered'],
    [{ nome: 'Coleta', dataSaidaEstoque: '1', dataEntrega: '2026-09-01' }, 'collection-in-progress'],
    [{ nome: 'Realizada', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '2026-09-01' }, 'collection-done'],
    [{ nome: 'Brasil', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '2026-09-01' }, 'in-hand-br'],
    [{ nome: 'Luminara', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '2026-09-01' }, 'sent-luminara'],
    [{ nome: 'Resultado', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '5', dataEnviadoLuminara: '2026-09-01' }, 'result-ready'],
    [{ nome: 'Concluído', statusResultado: 'Concluído' }, 'result-ready'],
    [{ nome: 'Status coleta', statusResultado: 'Coleta realizada' }, 'in-hand-br'],
    [{ nome: 'Status processo', statusResultado: 'Coleta em processo' }, 'collection-done']
  ] as const)('determines workflow stage %#', (patient, expected) => {
    expect(getPatientWorkflowKey(patient as NovoPaciente)).toBe(expected);
  });

  it('detects drafts irrespective of surrounding whitespace and accents', () => {
    expect(isDraftPatient({ nome: 'A', statusResultado: '  Rascunho  ' })).toBe(true);
    expect(isDraftPatient({ nome: 'A', statusResultado: 'Pendente' })).toBe(false);
  });

  it('returns status metadata and overdue tones for each non-final stage', () => {
    const incomplete = [
      { nome: 'A' },
      { nome: 'B', dataSaidaEstoque: '2026-09-01' },
      { nome: 'C', dataSaidaEstoque: '1', dataEntrega: '2026-09-01' },
      { nome: 'D', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '2026-09-01' },
      { nome: 'E', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '2026-09-01' },
      { nome: 'F', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '2026-09-01' }
    ] as NovoPaciente[];
    for (const patient of incomplete) {
      expect(getPatientStatusMeta({ ...patient, atrasado: true }).tone).toBe('danger');
      expect(getPatientStatusMeta(patient).label).toBeTruthy();
    }
    expect(getPatientStatusMeta({ nome: 'R', statusResultado: 'Rascunho', atrasado: true }).tone).toBe('neutral');
    expect(getPatientStatusMeta({ nome: 'Final', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '5', dataEnviadoLuminara: '2026-09-01', atrasado: true }).tone).toBe('success');
  });

  it('builds timelines with completed, current, upcoming and overdue states', () => {
    const timeline = buildPatientTimeline({ nome: 'A', dataSaidaEstoque: '2026-09-01', atrasado: true });
    expect(timeline.map((step) => step.state)).toEqual(['completed', 'overdue', 'upcoming', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
    const final = buildPatientTimeline({ nome: 'B', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '5', dataEnviadoLuminara: '2026-09-01', statusResultado: 'Resultado pronto' });
    expect(final.every((step) => step.state === 'completed')).toBe(true);
  });

  it('uses the furthest progress between dates and status fallback', () => {
    expect(getPatientWorkflowKey({
      nome: 'Status avança',
      dataSaidaEstoque: '1',
      dataEntrega: '2',
      statusResultado: 'Coleta realizada'
    })).toBe('in-hand-br');

    expect(getPatientWorkflowKey({
      nome: 'Datas vencem status atrasado',
      dataSaidaEstoque: '1',
      dataEntrega: '2',
      dataColetaProcesso: '3',
      dataColetaRealizada: '4',
      dataEmMaoBrasil: '5',
      dataEnviadoLuminara: '6',
      statusResultado: 'Pendente'
    })).toBe('result-ready');
  });

  it('counts every workflow category and chooses date/search fallbacks', () => {
    const patients: NovoPaciente[] = [
      { nome: 'A', statusResultado: 'Rascunho' },
      { nome: 'B' },
      { nome: 'C', dataSaidaEstoque: '2026-09-01' },
      { nome: 'D', dataSaidaEstoque: '1', dataEntrega: '2026-09-02' },
      { nome: 'E', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '2026-09-03' },
      { nome: 'F', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '2026-09-04' },
      { nome: 'G', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '2026-09-05' },
      { nome: 'H', dataSaidaEstoque: '1', dataEntrega: '2', dataColetaProcesso: '3', dataColetaRealizada: '4', dataEmMaoBrasil: '5', dataEnviadoLuminara: '2026-09-06' }
    ];
    expect(Object.values(countPatientsByWorkflow(patients))).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    expect(getPatientPrimaryDate({ nome: 'x', atualizadoEm: 'u', criadoEm: 'c' })).toBe('u');
    expect(getPatientPrimaryDate({ nome: 'x', criadoEm: 'c' })).toBe('c');
    expect(getPatientPrimaryDate({ nome: 'x', dataPrevisao: 'p' })).toBe('p');
    expect(getPatientSearchValue({ nome: 'A', codigoIdentificacao: '12', telefone: '34', codigoRastreio: 'BR' })).toBe('A 12 34 BR');
  });
});
