import { expect, test } from '@playwright/test';

test('fluxo público de produtos, pacientes, estoque e dashboard', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('Nenhum paciente encontrado.')).toBeVisible();

  await page.getByRole('link', { name: 'Produtos' }).click();
  await page.locator('input[name="nome"]').fill('Kit demonstrativo');
  await page.locator('input[name="codigoProduto"]').fill('01');
  await page.locator('input[name="codigoSerie"]').fill('DEMO');
  await page.locator('input[name="estoqueAtual"]').fill('3');
  await page.locator('input[name="estoqueMinimo"]').fill('2');
  await page.getByRole('button', { name: 'Cadastrar produto' }).click();
  await expect(page.getByText('Produto cadastrado com sucesso.')).toBeVisible();
  await page.getByRole('button', { name: 'Ver lista' }).click();
  const product = page.locator('.produto-item').filter({ hasText: 'Kit demonstrativo' });
  await expect(product).toContainText('3 un.');
  await product.getByRole('button', { name: '−' }).click();
  await expect(product).toContainText('2 un.');
  await product.getByRole('button', { name: 'Ver histórico' }).click();
  await expect(page.locator('.audit-panel')).toContainText('Ajuste de estoque');
  await product.getByRole('button', { name: 'Editar' }).click();
  await page.locator('input[name="estoqueMinimo"]').fill('2');
  await page.getByRole('button', { name: 'Atualizar produto' }).click();
  await expect(page.getByText('Produto atualizado com sucesso.')).toBeVisible();

  await page.getByRole('link', { name: 'Novo Paciente' }).click();
  await page.locator('input[name="nome"]').fill('Pessoa Demonstração');
  await page.locator('input[name="telefone"]').fill('00000000000');
  await page.locator('input[name="cpf"]').fill('00000000000');
  await page.locator('input[name="codigoIdentificacao"]').fill('DEMO-001');
  await page.getByRole('button', { name: '+ Adicionar produto' }).click();
  await page.getByRole('combobox', { name: 'Produto', exact: true }).selectOption({ label: 'Kit demonstrativo (2 un.)' });
  await page.getByRole('spinbutton', { name: 'Quantidade', exact: true }).fill('1');
  await page.locator('input[name="kitEntregueHoje"][value="sim"]').check();
  await page.getByRole('button', { name: 'Salvar Paciente' }).click();
  await page.getByRole('dialog', { name: 'Confirmação' }).getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('dialog', { name: 'Cadastro finalizado' })).toContainText('DEMO-001');
  await page.getByRole('dialog', { name: 'Cadastro finalizado' }).getByRole('button', { name: 'Fechar' }).click();

  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByText('Estoque em alerta')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Estoque atual' })).toContainText('1');
  await page.locator('input[name="search"]').fill('DEMO-001');
  await page.getByRole('row').filter({ hasText: 'DEMO-001' }).click();
  await expect(page.getByText('Linha do tempo')).toBeVisible();
  await expect(page.locator('.timeline-row')).toContainText('Kit saiu do estoque');
  await page.getByRole('button', { name: 'Fechar detalhes do paciente' }).click();

  await page.getByRole('link', { name: 'Novo Paciente' }).click();
  await page.locator('.patients-card').getByRole('button', { name: 'Ver lista' }).click();
  await page.getByRole('dialog', { name: 'Lista de pacientes' }).getByRole('button', { name: /DEMO-001/ }).click();
  await expect(page.locator('input[name="codigoIdentificacao"]')).toHaveValue('DEMO-001');
  await expect(page.getByRole('spinbutton', { name: 'Quantidade', exact: true })).toHaveValue('1');
  await page.getByRole('spinbutton', { name: 'Quantidade', exact: true }).fill('2');
  await page.getByRole('button', { name: 'Salvar Paciente' }).click();
  await page.getByRole('dialog', { name: 'Confirmação' }).getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('dialog', { name: 'Cadastro finalizado' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Cadastro finalizado' }).getByRole('button', { name: 'Fechar' }).click();

  const products = await (await request.get('/api/produtos')).json();
  expect(products[0].estoqueAtual).toBe(0);
  const failure = await request.post(`/api/produtos/${products[0].id}/ajustar-estoque`, { data: { delta: -1 } });
  expect(failure.status()).toBe(400);
  expect((await failure.json()).message).toContain('insuficiente');

  await page.getByRole('link', { name: 'Produtos' }).click();
  await page.getByRole('button', { name: 'Ver lista' }).click();
  const updatedProduct = page.locator('.produto-item').filter({ hasText: 'Kit demonstrativo' });
  await expect(updatedProduct).toContainText('0 un.');
  await updatedProduct.getByRole('button', { name: '−' }).click();
  await expect(page.getByRole('dialog', { name: 'Lista de produtos cadastrados' })).toContainText('insuficiente');
});

test('cadastro de médico e estoque individual', async ({ page, request }) => {
  const response = await request.post('/api/produtos', {
    data: { nome: 'Kit individual', codigoProduto: '90', codigoSerie: 'DEMO', estoqueAtual: 3, estoqueMinimo: 0 }
  });
  expect(response.status()).toBe(201);
  const product = await response.json();
  await page.goto('/medicos');
  await page.locator('input[name="medicoNome"]').fill('Médica Demonstração');
  await page.locator('input[name="medicoCrm"]').fill('000000');
  await page.locator('input[name="medicoCpf"]').fill('00000000000');
  await page.locator('input[name="medicoEspecialidade"]').fill('Demonstração');
  await page.locator('input[name="medicoEstoquePrivado"]').check();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByRole('button', { name: /Ver mais ativos/ }).click();
  const doctor = page.locator('.list-item').filter({ hasText: 'Médica Demonstração' });
  await expect(doctor).toBeVisible();
  await doctor.getByRole('button', { name: 'Estoque', exact: true }).click();
  const stockDialog = page.getByRole('dialog', { name: 'Estoque de Médica Demonstração' });
  await stockDialog.locator('select[name="produtoId"]').selectOption({ label: `Kit individual (#${product.id})` });
  await stockDialog.locator('input[name="delta"]').fill('2');
  await stockDialog.getByRole('button', { name: 'Ajustar' }).click();
  await expect(stockDialog).toContainText('Kit individual');
  await expect(stockDialog.locator('.badge')).toHaveText('2');
});
