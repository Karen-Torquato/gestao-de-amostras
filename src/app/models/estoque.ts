export interface MovimentoEstoque {
  id?: number;
  tipo: 'ENTRADA' | 'SAIDA';
  quantidade: number;
  motivo: string;
  data?: string;
}

export interface EstoqueSnapshot {
  totalKits: number;
  historico: MovimentoEstoque[];
}
