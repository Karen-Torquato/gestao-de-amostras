# Fluxo Amostras

Aplicação de portfólio para acompanhar pedidos, estoque e etapas de amostras. Luminara é um país fictício.

Esta demonstração é independente: não usa o backend nem os dados do projeto original. Não há login, controle de acesso ou persistência. Os cadastros começam vazios, são compartilhados entre visitantes da mesma instância e desaparecem ao reiniciar o BFF. **Não insira dados pessoais ou informações reais.** A gestão de usuários foi removida porque não existe autenticação.

## Executar

Requer Node.js compatível com Angular 21.

```bash
npm install
npm run build
npm run bff
```

Abra `http://localhost:3000`. Para desenvolvimento, execute `npm run bff` em um terminal e `npm start` em outro; abra `http://localhost:4200`.

O BFF escuta apenas em `127.0.0.1` por padrão. Para hospedar a demonstração, configure `HOST` e `PORT` no ambiente de execução. Como qualquer visitante pode ler e alterar os mesmos dados temporários, use somente informações fictícias e não utilize esta aplicação para atendimento real.

## Testes

```bash
npm test
npm run test:bff
```
