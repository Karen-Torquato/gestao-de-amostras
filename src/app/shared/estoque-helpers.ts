import { Produto } from '../models/produto';

export function sumProdutosEmEstoque(produtos: Pick<Produto, 'estoqueAtual'>[] = []): number {
  return produtos.reduce((total, produto) => total + Math.max(0, Number(produto.estoqueAtual ?? 0)), 0);
}

export function getProdutosEmEstoqueBaixo(produtos: Produto[] = []): Produto[] {
  return produtos.filter((produto) => Number(produto.estoqueAtual ?? 0) <= Number(produto.estoqueMinimo ?? 5));
}