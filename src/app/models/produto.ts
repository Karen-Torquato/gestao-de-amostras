export interface Produto {
  id?: number;
  nome: string;
  codigoProduto: string;
  codigoSerie: string;
  estoqueAtual: number;
  estoqueMinimo?: number;
  ultimaSequencia?: number;
}

export type ProdutoInput = Omit<Produto, 'id' | 'ultimaSequencia'>;

export interface ProdutoAuditoria {
  id?: number;
  tipo: 'ENTRADA' | 'SAIDA';
  quantidade: number;
  motivo?: string;
  saldoAnterior?: number;
  saldoPosterior?: number;
  registradoEm?: string;
  usuario?: string;
}
