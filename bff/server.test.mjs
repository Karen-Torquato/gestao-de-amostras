import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './server.mjs';

const server = createApp();
let base;
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => new Promise((resolve) => server.close(resolve)));

async function request(path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: response.status === 204 ? undefined : await response.json() };
}

test('cadastros começam vazios e o fluxo de produtos e pacientes atualiza o estoque uma vez', async () => {
  assert.deepEqual((await request('/pacientes')).body.content, []);
  assert.deepEqual((await request('/produtos')).body, []);
  const produto = (await request('/produtos', 'POST', { nome: 'Kit fictício', codigoProduto: '01', codigoSerie: 'A', estoqueAtual: 3, estoqueMinimo: 1 })).body;
  const draft = (await request('/pacientes', 'POST', { nome: 'Pessoa fictícia', statusResultado: 'Rascunho' })).body;
  assert.equal((await request('/estoque')).body.totalKits, 3);
  const active = await request(`/pacientes/${draft.id}`, 'PUT', { statusResultado: 'Pendente', itensPedido: [{ produtoId: produto.id, quantidade: 2 }] });
  assert.equal(active.status, 200);
  assert.ok(active.body.dataSaidaEstoque);
  assert.equal((await request('/estoque')).body.totalKits, 1);
  await request(`/pacientes/${draft.id}`, 'PUT', { nome: 'Pessoa fictícia', observacoes: 'Atualizado' });
  assert.equal((await request('/estoque')).body.totalKits, 1);
  assert.equal((await request(`/produtos/${produto.id}/auditoria`)).body.length, 2);
  const invalid = await request('/pacientes', 'POST', { nome: 'Outro', itensPedido: [{ produtoId: produto.id, quantidade: 2 }] });
  assert.equal(invalid.status, 409);
  assert.equal((await request('/estoque')).body.totalKits, 1);
  assert.equal((await request('/pacientes')).body.content.length, 1);
});

test('médicos e estoques individuais podem ser criados e atualizados', async () => {
  const produto = (await request('/produtos')).body[0];
  const medico = (await request('/medicos', 'POST', { nome: 'Médica fictícia' })).body;
  const adjusted = await request(`/medicos/${medico.id}/estoque`, 'POST', { produtoId: produto.id, delta: 2 });
  assert.equal(adjusted.body.quantidadeAtual, 2);
  assert.equal((await request(`/medicos/${medico.id}/estoque`)).body.length, 1);
  assert.equal((await request(`/medicos/${medico.id}`, 'DELETE')).status, 204);
  assert.equal((await request('/medicos')).body[0].ativo, false);
  assert.equal((await request(`/medicos/${medico.id}/definitivo`, 'DELETE')).status, 204);
  assert.deepEqual((await request('/medicos')).body, []);
});

test('movimentação identifica o produto, registra auditoria e rejeita saídas inválidas', async () => {
  const produto = (await request('/produtos', 'POST', { nome: 'Kit teste', codigoProduto: '02', codigoSerie: 'B', estoqueAtual: 2, estoqueMinimo: 1 })).body;
  const entrada = await request('/estoque/movimentar', 'POST', { produtoId: produto.id, tipo: 'ENTRADA', quantidade: 3, motivo: 'Reposição fictícia' });
  assert.equal(entrada.status, 200);
  assert.equal(entrada.body.historico[0].produtoId, produto.id);
  assert.equal((await request(`/produtos/${produto.id}/auditoria`)).body[0].saldoPosterior, 5);
  assert.equal((await request('/estoque/movimentar', 'POST', { produtoId: produto.id, tipo: 'SAIDA', quantidade: 6, motivo: 'Teste' })).status, 400);
  assert.equal((await request('/estoque/movimentar', 'POST', { tipo: 'ENTRADA', quantidade: 1, motivo: 'Teste' })).status, 404);
  assert.equal((await request('/estoque/movimentar', 'POST', { produtoId: produto.id, tipo: 'OUTRO', quantidade: 1, motivo: 'Teste' })).status, 400);
  assert.equal((await request('/produtos')).body.find((p) => p.id === produto.id).estoqueAtual, 5);
});

test('edição do pedido ajusta diferenças atomicamente e conserva o saldo em edições comuns', async () => {
  const primeiro = (await request('/produtos', 'POST', { nome: 'Kit A', codigoProduto: '03', codigoSerie: 'A', estoqueAtual: 5 })).body;
  const segundo = (await request('/produtos', 'POST', { nome: 'Kit B', codigoProduto: '04', codigoSerie: 'B', estoqueAtual: 1 })).body;
  const paciente = (await request('/pacientes', 'POST', { nome: 'Pessoa fictícia', statusResultado: 'Pendente', itensPedido: [{ produtoId: primeiro.id, quantidade: 2 }] })).body;
  const failed = await request(`/pacientes/${paciente.id}`, 'PUT', { itensPedido: [{ produtoId: primeiro.id, quantidade: 1 }, { produtoId: segundo.id, quantidade: 2 }] });
  assert.equal(failed.status, 409);
  let products = (await request('/produtos')).body;
  assert.equal(products.find((p) => p.id === primeiro.id).estoqueAtual, 3);
  assert.equal(products.find((p) => p.id === segundo.id).estoqueAtual, 1);
  const updated = await request(`/pacientes/${paciente.id}`, 'PUT', { itensPedido: [{ produtoId: primeiro.id, quantidade: 1 }, { produtoId: segundo.id, quantidade: 1 }] });
  assert.equal(updated.body.quantidadeKits, 2);
  products = (await request('/produtos')).body;
  assert.equal(products.find((p) => p.id === primeiro.id).estoqueAtual, 4);
  assert.equal(products.find((p) => p.id === segundo.id).estoqueAtual, 0);
  const same = await request(`/pacientes/${paciente.id}`, 'PUT', { nome: 'Pessoa alterada', quantidadeKits: 99 });
  assert.equal(same.body.quantidadeKits, 2);
  assert.equal((await request(`/produtos/${primeiro.id}/auditoria`)).body[0].motivo, 'Alteração de pedido');
});

test('valida campos do produto em criação e edição', async () => {
  assert.equal((await request('/produtos', 'POST', { nome: 12, codigoProduto: 'x', codigoSerie: 'x', estoqueAtual: 1 })).status, 400);
  assert.equal((await request('/produtos', 'POST', { nome: 'Kit', codigoProduto: 'x', codigoSerie: 'x', estoqueAtual: 1, estoqueMinimo: -1 })).status, 400);
  const produto = (await request('/produtos')).body[0];
  assert.equal((await request(`/produtos/${produto.id}`, 'PUT', { estoqueMinimo: -1 })).status, 400);
  assert.equal((await request(`/produtos/${produto.id}`, 'PUT', { nome: '' })).status, 400);
});

test('CORS permite apenas origens locais e configuradas', async () => {
  const old = process.env.CORS_ORIGIN;
  process.env.CORS_ORIGIN = 'https://demo.example';
  const corsServer = createApp();
  if (old === undefined) delete process.env.CORS_ORIGIN;
  else process.env.CORS_ORIGIN = old;
  await new Promise((resolve) => corsServer.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${corsServer.address().port}/api/produtos`;
    for (const origin of ['http://localhost:4200', 'https://demo.example']) {
      const response = await fetch(url, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' } });
      assert.equal(response.status, 204);
      assert.equal(response.headers.get('access-control-allow-origin'), origin);
    }
    const rejected = await fetch(url, { method: 'OPTIONS', headers: { Origin: 'https://outra.example' } });
    assert.equal(rejected.status, 403);
    assert.equal(rejected.headers.get('access-control-allow-origin'), null);
    const crossOriginWrite = await fetch(url, { method: 'POST', headers: { Origin: 'https://outra.example', 'Content-Type': 'text/plain' }, body: '{}' });
    assert.equal(crossOriginWrite.status, 403);
    const wrongType = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
    assert.equal(wrongType.status, 415);
  } finally {
    await new Promise((resolve) => corsServer.close(resolve));
  }
});
