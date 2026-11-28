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
