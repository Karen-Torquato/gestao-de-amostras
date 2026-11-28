export interface Medico {
  id?: number;
  nome: string;
  cpf?: string;
  crm?: string;
  email?: string;
  telefone?: string;
  especialidade?: string;
  estoquePrivado?: boolean;
  ativo?: boolean;
}

export interface MedicoEstoqueResumo {
  id?: number;
  produtoId?: number;
  produtoNome?: string;
  quantidadeAtual?: number;
  estoqueMinimo?: number;
}

