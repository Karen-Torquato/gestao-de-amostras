import { describe, expect, it } from 'vitest';
import { getProdutosEmEstoqueBaixo, sumProdutosEmEstoque } from './estoque-helpers';

describe('estoque helpers', () => {
  it('returns zero for empty or negative inventory and sums positive stock', () => {
    expect(sumProdutosEmEstoque()).toBe(0);
    expect(sumProdutosEmEstoque([{ estoqueAtual: -3 }, { estoqueAtual: 4 }, { estoqueAtual: 2 }])).toBe(6);
  });

  it('uses the default minimum of five and does not mutate product input', () => {
    const products = [
      { nome: 'A', estoqueAtual: 4 },
      { nome: 'B', estoqueAtual: 5 },
      { nome: 'C', estoqueAtual: 1, estoqueMinimo: 1 }
    ] as never[];
    const lowStock = getProdutosEmEstoqueBaixo(products as never);
    expect(lowStock.map((product) => product.nome)).toEqual(['A', 'B', 'C']);
    expect(products).toHaveLength(3);
  });
});
