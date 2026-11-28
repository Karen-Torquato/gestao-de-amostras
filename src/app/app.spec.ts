import { describe, expect, it } from 'vitest';
import { buildPatientTimeline, countPatientsByWorkflow, getPatientWorkflowKey, isDraftPatient } from './shared/patient-workflow';
import { getProdutosEmEstoqueBaixo, sumProdutosEmEstoque } from './shared/estoque-helpers';

function createJwt(expirationSeconds: number): string {
  const payload = btoa(JSON.stringify({ exp: expirationSeconds }))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `header.${payload}.signature`;
}

describe('patient workflow', () => {
  it('detects draft records', () => {
    const patient = { nome: 'Ana', statusResultado: 'Rascunho' } as any;

    expect(isDraftPatient(patient)).toBe(true);
    expect(getPatientWorkflowKey(patient)).toBe('draft');
  });

  it('identifies the next actionable stage in the workflow', () => {
    const patient = { nome: 'Bruno', dataSaidaEstoque: '2026-08-10', statusResultado: 'Pendente' } as any;

    expect(getPatientWorkflowKey(patient)).toBe('delivered');
  });

  it('marks the current and completed timeline steps', () => {
    const patient = {
      nome: 'Carla',
      dataSaidaEstoque: '2026-08-10',
      dataEntrega: '2026-08-12',
      statusResultado: 'Pendente'
    } as any;

    const timeline = buildPatientTimeline(patient);

    expect(timeline[0].state).toBe('completed');
    expect(timeline[1].state).toBe('completed');
    expect(timeline[2].state).toBe('current');
  });

  it('counts patients by workflow stage using the first pending step rule', () => {
    const patients = [
      { nome: 'A', dataSaidaEstoque: '2026-08-10', dataEntrega: '2026-08-12' } as any,
      { nome: 'B', dataSaidaEstoque: '2026-08-11' } as any,
      { nome: 'C', statusResultado: 'Rascunho' } as any,
      { nome: 'D' } as any
    ];

    const counts = countPatientsByWorkflow(patients);

    expect(counts['stock-left']).toBe(1);
    expect(counts.delivered).toBe(1);
    expect(counts.draft).toBe(1);
  });

  it('sums the current total inventory from all products', () => {
    const produtos = [
      { nome: 'Kit A', estoqueAtual: 4 },
      { nome: 'Kit B', estoqueAtual: 7 },
      { nome: 'Kit C', estoqueAtual: 2 }
    ] as any[];

    expect(sumProdutosEmEstoque(produtos)).toBe(13);
  });

  it('returns all products that are below their minimum stock threshold', () => {
    const produtos = [
      { nome: 'Kit A', estoqueAtual: 4, estoqueMinimo: 5 },
      { nome: 'Kit B', estoqueAtual: 9, estoqueMinimo: 5 },
      { nome: 'Kit C', estoqueAtual: 2, estoqueMinimo: 3 },
      { nome: 'Kit D', estoqueAtual: 6 }
    ] as any[];

    expect(getProdutosEmEstoqueBaixo(produtos).map((produto) => produto.nome)).toEqual(['Kit A', 'Kit C']);
  });

  it('creates JWT fixtures with both valid and expired timestamps', () => {
    expect(createJwt(Math.floor(Date.now() / 1000) + 60)).not.toBe(createJwt(Math.floor(Date.now() / 1000) - 60));
  });
});

