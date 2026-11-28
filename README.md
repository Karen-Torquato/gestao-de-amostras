# Fluxo Amostras

Aplicação de portfólio para demonstrar o acompanhamento de pedidos de amostras, produtos, estoque, médicos e etapas de atendimento. É uma versão genérica e independente, sem dados de clientes; Luminara é um país fictício.

**Use somente dados fictícios.** A demonstração não possui autenticação ou controle de acesso: qualquer visitante pode ler, alterar ou excluir os dados compartilhados da instância. Não insira dados pessoais, de pacientes reais ou informações confidenciais. Os dados ficam somente na memória do BFF e são apagados ao reiniciar; diferentes instâncias não compartilham dados.

## Arquitetura e tecnologias

- Angular 21, TypeScript, RxJS e SCSS no frontend.
- Node.js com servidor HTTP nativo para o BFF e para servir o build do Angular.
- Dados temporários em memória, sem banco de dados.
- Vitest e Node Test Runner para testes; Playwright para testes funcionais no navegador.

O frontend usa URLs relativas `/api`. No modo recomendado, o BFF serve o frontend e a API na mesma origem. Se hospedar o frontend separadamente, configure um proxy ou rewrite para encaminhar `/api` ao BFF; o CORS sozinho não muda o destino das requisições.

## Executar localmente

Use uma versão do Node.js compatível com Angular 21 (Node 20.19+ ou outra versão suportada pelo Angular) e npm.

```bash
npm ci
npm run build
npm run bff
```

Abra `http://localhost:3000`. Para desenvolvimento com atualização automática, inicie o BFF com `npm run bff` em um terminal e o Angular com `npm start` em outro; abra `http://localhost:4200`. O proxy de desenvolvimento encaminha `/api` para `http://127.0.0.1:3000`; se mudar a porta do BFF, defina `BFF_TARGET` no ambiente do Angular antes de iniciar `npm start`.

## Configuração do servidor

Nenhuma variável é obrigatória para execução local:

| Variável | Finalidade | Padrão |
| --- | --- | --- |
| `PORT` | Porta HTTP do BFF. | `3000` |
| `HOST` | Endereço de escuta do BFF. | `127.0.0.1`; `0.0.0.0` se `NODE_ENV=production` ou `RENDER` estiver definido |
| `CORS_ORIGIN` | Origens adicionais permitidas, separadas por vírgula e incluindo protocolo e porta quando necessária. | Nenhuma adicional; localhost e 127.0.0.1 na porta 4200 são permitidos para desenvolvimento. |
| `BFF_TARGET` | Destino do proxy do servidor de desenvolvimento Angular. | `http://127.0.0.1:3000` |
| `NODE_ENV` | Com `production`, o servidor escuta em todas as interfaces por padrão. | Não definido |
| `FUNCTIONAL_TEST_PORT` | Porta isolada usada pelos testes funcionais. | `4318` |

Para Render, use `npm ci && npm run build` como comando de build e `npm run bff` como comando de inicialização. A plataforma fornece `PORT`; defina `NODE_ENV=production` ou `HOST=0.0.0.0` se necessário. Configure `CORS_ORIGIN` com a origem exata do frontend apenas quando ele estiver em outra origem e configure também o proxy/rewrite `/api`. Não use `*`.

## Funcionalidades

- Cadastro, edição e listagem de produtos; saldo, estoque mínimo, ajustes e histórico por produto.
- Cadastro e edição de pacientes e rascunhos, com busca e itens do pedido. A identificação é informada manualmente. Para salvar um rascunho, preencha ou remova linhas incompletas de produtos, evitando perda dos itens.
- A finalização do pedido debita os produtos; a edição dos itens ajusta a diferença, sem permitir saldo negativo. A quantidade de kits no dashboard é alterada pela edição dos itens em Novo Paciente.
- Dashboard com alertas por produto, indicadores e linha do tempo.
- Cadastro e gestão de médicos e seus saldos individuais. O estoque individual é separado do estoque geral; ajustá-lo não transfere produtos automaticamente.

## Testes

```bash
npm test
npm run test:bff
npx playwright install chromium
npm run test:funcional
```

Os testes funcionais em `automacao/` fazem um build e iniciam uma instância isolada do BFF na porta `4318`; não reutilizam um servidor existente. Podem ser executados em outra porta com `FUNCTIONAL_TEST_PORT`. O fluxo usa somente dados fictícios e desaparece quando o servidor de teste é encerrado.

## Estrutura

- `src/app/pages/`: páginas e componentes.
- `src/app/services/`, `models/` e `shared/`: integração HTTP, tipos e funções compartilhadas.
- `bff/`: servidor HTTP, API e testes do BFF.
- `automacao/`: configuração e testes funcionais Playwright.
- `public/`: arquivos estáticos.

## Limitações para publicação

Esta aplicação é apenas uma demonstração, não um sistema de saúde ou produção para dados reais. Não há autenticação, persistência, isolamento entre visitantes, auditoria permanente nem garantia de disponibilidade. Uma publicação pública exige proteção e limites de tráfego no provedor, monitoramento e avaliação dos riscos de abuso; CORS não é autenticação. Use HTTPS e uma única instância se for necessário que visitantes vejam o mesmo estado temporário. A aplicação carrega fontes do Google Fonts, o que requer acesso externo e implica requisições do navegador a esse serviço.
