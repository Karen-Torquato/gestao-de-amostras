import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'fluxo-amostras', 'browser');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

async function bodyOf(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'Use Content-Type application/json.');
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (Buffer.byteLength(text) > 65536) fail(413, 'Conteúdo muito grande.');
  }
  try {
    const body = JSON.parse(text);
    if (!body || Array.isArray(body) || typeof body !== 'object') throw new Error();
    return body;
  } catch {
    fail(400, 'Informe um objeto JSON válido.');
  }
}

function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

export function createApp() {
  const pacientes = [];
  const produtos = [];
  const medicos = [];
  const estoqueMedicos = new Map();
  const auditoriaProdutos = new Map();
  const historico = [];
  let nextId = 1;
  const id = () => nextId++;
  const find = (list, value) => {
    const item = list.find((entry) => entry.id === Number(value));
    if (!item) fail(404, 'Registro não encontrado.');
    return item;
  };
  const stock = () => ({ totalKits: produtos.reduce((sum, item) => sum + item.estoqueAtual, 0), historico });
  const allowedOrigins = new Set([
    'http://localhost:4200',
    'http://127.0.0.1:4200',
    ...(process.env.CORS_ORIGIN || '').split(',').map((value) => value.trim()).filter(Boolean)
  ]);
  const productQuantities = (items) => {
    if (!Array.isArray(items) || !items.length) fail(400, 'Informe os produtos do pedido.');
    const quantities = new Map();
    for (const item of items) {
      if (!item || typeof item !== 'object') fail(400, 'Produto do pedido inválido.');
      const produto = find(produtos, item.produtoId);
      if (!Number.isSafeInteger(item.quantidade) || item.quantidade < 1) fail(400, 'Quantidade inválida.');
      const quantity = (quantities.get(produto) || 0) + item.quantidade;
      if (!Number.isSafeInteger(quantity)) fail(400, 'Quantidade inválida.');
      quantities.set(produto, quantity);
    }
    return quantities;
  };
  const adjust = (produto, delta, motivo) => {
    if (!Number.isSafeInteger(delta) || delta === 0 || !Number.isSafeInteger(produto.estoqueAtual + delta) || produto.estoqueAtual + delta < 0) fail(400, 'Quantidade de estoque inválida ou insuficiente.');
    const anterior = produto.estoqueAtual;
    produto.estoqueAtual += delta;
    const evento = { id: id(), produtoId: produto.id, produtoNome: produto.nome, tipo: delta > 0 ? 'ENTRADA' : 'SAIDA', quantidade: Math.abs(delta), motivo, saldoAnterior: anterior, saldoPosterior: produto.estoqueAtual, registradoEm: new Date().toISOString(), usuario: 'Demonstração' };
    auditoriaProdutos.get(produto.id).unshift(evento);
    historico.unshift({ ...evento, data: evento.registradoEm });
  };

  return http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin) res.setHeader('Vary', 'Origin');
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') { res.writeHead(origin && !allowedOrigins.has(origin) ? 403 : 204); res.end(); return; }

    try {
      const url = new URL(req.url, 'http://localhost');
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'api' && origin && !['GET', 'HEAD'].includes(req.method) && !allowedOrigins.has(origin)) {
        let originHost;
        try { originHost = new URL(origin).host; } catch { fail(403, 'Origem não permitida.'); }
        if (originHost !== req.headers.host) fail(403, 'Origem não permitida.');
      }
      if (parts[0] !== 'api') {
        if (req.method !== 'GET' && req.method !== 'HEAD') fail(405, 'Método não permitido.');
        const requested = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (requested !== root && !requested.startsWith(root + path.sep)) fail(400, 'Caminho inválido.');
        let file = requested;
        if (url.pathname === '/' || !path.extname(url.pathname)) file = path.join(root, 'index.html');
        let data;
        try { data = await readFile(file); }
        catch (error) {
          if (error.code === 'ENOENT' || error.code === 'EISDIR') fail(404, 'Arquivo não encontrado. Execute npm run build.');
          throw error;
        }
        res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
        res.end(req.method === 'HEAD' ? undefined : data);
        return;
      }

      const [, resource, itemId, action] = parts;
      const method = req.method;
      if (resource === 'estoque' && !itemId && method === 'GET') return send(res, 200, stock());
      if (resource === 'estoque' && itemId === 'movimentar' && !action && method === 'POST') {
        const input = await bodyOf(req);
        if (!['ENTRADA', 'SAIDA'].includes(input.tipo) || !Number.isSafeInteger(input.quantidade) || input.quantidade < 1 || typeof input.motivo !== 'string' || !input.motivo.trim()) fail(400, 'Dados da movimentação inválidos.');
        const produto = find(produtos, input.produtoId);
        adjust(produto, input.tipo === 'ENTRADA' ? input.quantidade : -input.quantidade, input.motivo.trim());
        return send(res, 200, stock());
      }
      if (resource === 'produtos') {
        if (!itemId && method === 'GET') return send(res, 200, produtos);
        if (!itemId && method === 'POST') {
          const input = await bodyOf(req);
          if (typeof input.nome !== 'string' || !input.nome.trim() || typeof input.codigoProduto !== 'string' || !input.codigoProduto.trim() || typeof input.codigoSerie !== 'string' || !input.codigoSerie.trim() || !Number.isSafeInteger(input.estoqueAtual) || input.estoqueAtual < 0 || (input.estoqueMinimo !== undefined && (!Number.isSafeInteger(input.estoqueMinimo) || input.estoqueMinimo < 0))) fail(400, 'Dados do produto inválidos.');
          input.nome = input.nome.trim();
          input.codigoProduto = input.codigoProduto.trim();
          input.codigoSerie = input.codigoSerie.trim();
          if (produtos.some((p) => p.codigoProduto === input.codigoProduto && p.codigoSerie === input.codigoSerie)) fail(409, 'Produto já cadastrado.');
          const produto = { ...input, id: id(), ultimaSequencia: 0 };
          produtos.push(produto);
          auditoriaProdutos.set(produto.id, []);
          if (produto.estoqueAtual) {
            const inicial = produto.estoqueAtual;
            produto.estoqueAtual = 0;
            adjust(produto, inicial, 'Estoque inicial');
          }
          return send(res, 201, produto);
        }
        if (itemId) {
          const produto = find(produtos, itemId);
          if (action === 'auditoria' && method === 'GET') return send(res, 200, auditoriaProdutos.get(produto.id));
          if (action === 'ajustar-estoque' && method === 'POST') {
            const input = await bodyOf(req);
            adjust(produto, input.delta, 'Ajuste de estoque');
            return send(res, 200, produto);
          }
          if (!action && method === 'PUT') {
            const input = await bodyOf(req);
            for (const field of ['nome', 'codigoProduto', 'codigoSerie']) {
              if (field in input && (typeof input[field] !== 'string' || !input[field].trim())) fail(400, 'Dados do produto inválidos.');
              if (field in input) input[field] = input[field].trim();
            }
            if ('estoqueAtual' in input && (!Number.isSafeInteger(input.estoqueAtual) || input.estoqueAtual < 0)) fail(400, 'Estoque inválido.');
            if ('estoqueMinimo' in input && (!Number.isSafeInteger(input.estoqueMinimo) || input.estoqueMinimo < 0)) fail(400, 'Estoque mínimo inválido.');
            if (produtos.some((p) => p !== produto && p.codigoProduto === (input.codigoProduto ?? produto.codigoProduto) && p.codigoSerie === (input.codigoSerie ?? produto.codigoSerie))) fail(409, 'Produto já cadastrado.');
            if ('estoqueAtual' in input && input.estoqueAtual !== produto.estoqueAtual) adjust(produto, input.estoqueAtual - produto.estoqueAtual, 'Atualização de produto');
            for (const field of ['nome', 'codigoProduto', 'codigoSerie', 'estoqueAtual', 'estoqueMinimo']) if (field in input) produto[field] = input[field];
            return send(res, 200, produto);
          }
        }
      }
      if (resource === 'pacientes') {
        if (!itemId && method === 'GET') return send(res, 200, { content: [...pacientes].reverse() });
        if (!itemId && method === 'POST' || itemId && !action && method === 'PUT') {
          const input = await bodyOf(req);
          const existing = itemId ? find(pacientes, itemId) : undefined;
          const patient = { ...existing, ...input };
          if (typeof patient.nome !== 'string' || !patient.nome.trim()) fail(400, 'Informe o nome do paciente.');
          const draft = patient.statusResultado === 'Rascunho';
          if (existing && existing.statusResultado !== 'Rascunho' && draft) fail(409, 'Um cadastro finalizado não pode voltar a rascunho.');
          if (!draft && (!existing || existing.statusResultado === 'Rascunho' || 'itensPedido' in input)) {
            const quantities = productQuantities(patient.itensPedido);
            const previous = existing && existing.statusResultado !== 'Rascunho' ? productQuantities(existing.itensPedido) : new Map();
            const total = [...quantities.values()].reduce((sum, quantity) => sum + quantity, 0);
            if (!Number.isSafeInteger(total)) fail(400, 'Quantidade inválida.');
            const changedProducts = new Set([...previous.keys(), ...quantities.keys()]);
            for (const produto of changedProducts) {
              const difference = (quantities.get(produto) || 0) - (previous.get(produto) || 0);
              if (produto.estoqueAtual < difference) fail(409, `Estoque insuficiente para ${produto.nome}.`);
              if (!Number.isSafeInteger(produto.estoqueAtual - difference)) fail(400, 'Quantidade de estoque inválida.');
            }
            for (const produto of changedProducts) {
              const difference = (quantities.get(produto) || 0) - (previous.get(produto) || 0);
              if (difference) adjust(produto, -difference, existing && existing.statusResultado !== 'Rascunho' ? 'Alteração de pedido' : 'Pedido de amostra');
              if (difference > 0) produto.ultimaSequencia += difference;
            }
            patient.quantidadeKits = total;
            patient.dataSaidaEstoque ||= new Date().toISOString();
            if (patient.kitEntregueHoje === 'sim') {
              patient.dataEntrega ||= new Date().toISOString();
              patient.dataColetaProcesso ||= patient.dataEntrega;
            }
          }
          if (!draft && existing && existing.statusResultado !== 'Rascunho' && !('itensPedido' in input)) {
            patient.quantidadeKits = existing.quantidadeKits;
          }
          const now = new Date().toISOString();
          if (existing) {
            Object.assign(existing, patient, { id: existing.id, criadoEm: existing.criadoEm, atualizadoEm: now });
            return send(res, 200, existing);
          }
          const created = { ...patient, id: id(), criadoEm: now, atualizadoEm: now };
          pacientes.push(created);
          return send(res, 201, created);
        }
        if (itemId && !action && method === 'GET') return send(res, 200, find(pacientes, itemId));
      }
      if (resource === 'medicos') {
        if (!itemId && method === 'GET') return send(res, 200, medicos);
        if (!itemId && method === 'POST') {
          const input = await bodyOf(req);
          if (typeof input.nome !== 'string' || !input.nome.trim()) fail(400, 'Informe o nome do médico.');
          const medico = { ...input, id: id(), ativo: true };
          medicos.push(medico);
          return send(res, 201, medico);
        }
        if (itemId) {
          const medico = find(medicos, itemId);
          if (!action && method === 'PUT') {
            Object.assign(medico, await bodyOf(req), { id: medico.id });
            return send(res, 200, medico);
          }
          if (method === 'DELETE' && (!action || action === 'definitivo')) {
            if (action) { medicos.splice(medicos.indexOf(medico), 1); estoqueMedicos.delete(medico.id); }
            else medico.ativo = false;
            res.writeHead(204); res.end(); return;
          }
          if (action === 'estoque' && method === 'GET') return send(res, 200, estoqueMedicos.get(medico.id) || []);
          if (action === 'estoque' && method === 'POST') {
            const input = await bodyOf(req);
            const produto = find(produtos, input.produtoId);
            if (!Number.isSafeInteger(input.delta) || input.delta === 0 || (input.estoqueMinimo !== undefined && (!Number.isSafeInteger(input.estoqueMinimo) || input.estoqueMinimo < 0))) fail(400, 'Quantidade inválida.');
            const items = estoqueMedicos.get(medico.id) || [];
            let item = items.find((entry) => entry.produtoId === produto.id);
            if (!Number.isSafeInteger((item?.quantidadeAtual || 0) + input.delta) || (item?.quantidadeAtual || 0) + input.delta < 0) fail(400, 'Estoque insuficiente.');
            if (!item) { item = { id: id(), produtoId: produto.id, produtoNome: produto.nome, quantidadeAtual: 0 }; items.push(item); }
            item.quantidadeAtual += input.delta;
            item.estoqueMinimo = input.estoqueMinimo ?? item.estoqueMinimo ?? 0;
            estoqueMedicos.set(medico.id, items);
            return send(res, 200, item);
          }
        }
      }
      fail(404, 'Endpoint não encontrado.');
    } catch (error) {
      if (!error.status) console.error('Erro no BFF:', error);
      send(res, error.status || 500, { message: error.status ? error.message : 'Erro interno no servidor.' });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || (process.env.NODE_ENV === 'production' || process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
  createApp().listen(port, host, () => console.log(`Fluxo Amostras disponível em http://${host}:${port}`));
}
