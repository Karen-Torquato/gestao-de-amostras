import { describe, expect, it } from 'vitest';
import { gerarCodigoPaciente } from './paciente-codigo';

describe('gerarCodigoPaciente', () => {
  it('gera o código recorrente com produto, ano, mês e sequência', () => {
    const codigo = gerarCodigoPaciente({ codigoProduto: '05', ultimaSequencia: 7 } as any, new Date('2026-08-15'));

    expect(codigo).toBe('10052026080008');
  });
});
