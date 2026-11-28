export function gerarCodigoPaciente(
  produto: { codigoProduto?: string | null; ultimaSequencia?: number | null },
  dataReferencia: Date = new Date()
): string {
  const codigoProduto = String(produto?.codigoProduto ?? '').replace(/\D+/g, '').padStart(3, '0');
  const ano = dataReferencia.getFullYear();
  const mes = String(dataReferencia.getMonth() + 1).padStart(2, '0');
  const sequencia = Number(produto?.ultimaSequencia ?? 0) + 1;
  const sequenciaFormatada = String(sequencia).padStart(4, '0');

  return `1${codigoProduto}${ano}${mes}${sequenciaFormatada}`;
}
