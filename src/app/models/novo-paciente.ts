export type NovoPacienteStatus =
  | 'Pendente'
  | 'Em Andamento'
  | 'Concluído'
  | 'Concluido'
  | 'Rascunho'
  | 'Coleta em processo'
  | 'Coleta realizada'
  | 'Em mão Centro de Amostras Brasil'
  | 'Enviado para Centro de Amostras Luminara'
  | 'Resultado pronto';

export interface NovoPaciente {
  id?: number;
  nome: string;
  cpf?: string;
  telefone?: string;
  email?: string;
  endereco?: string;
  observacoes?: string;
  quantidadeKits?: number;
  codigoRastreio?: string;
  codigoIdentificacao?: string;
  kitEntregueHoje?: 'sim' | 'nao' | '';
  itensPedido?: { produtoId: number; quantidade: number }[];
  dataSaidaEstoque?: string;
  dataEntrega?: string;
  dataPrevisao?: string;
  atrasado?: boolean;
  dataColetaProcesso?: string;
  dataColetaRealizada?: string;
  dataEmMaoBrasil?: string;
  dataEnviadoLuminara?: string;
  statusResultado?: NovoPacienteStatus;
  criadoEm?: string;
  atualizadoEm?: string;
  createdAt?: string;
  updatedAt?: string;
  criado_em?: string;
  atualizado_em?: string;
}

export type NovoPacienteInput = Omit<Partial<NovoPaciente>, 'id' | 'criadoEm' | 'atualizadoEm'> & {
  nome: string;
};
