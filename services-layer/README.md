# Services Layer — Gestão Inteligente de Assistência Técnica e Intervenções

Camada de integração desenvolvida no âmbito do projeto académico da unidade curricular de Integração da Empresa.

## 1. Objetivo

A Services Layer disponibiliza uma API REST que permite à aplicação Mendix e ao workflow n8n comunicar com o ERP Moloni ON, sem necessidade de utilizarem diretamente a sua API GraphQL.

A solução centraliza a autenticação, a execução das operações GraphQL, a validação das respostas e o tratamento de erros.

## 2. Tecnologias

- n8n 2.46.4 (workflows com nós Webhook, HTTP Request e Code)
- JavaScript (apenas nos nós Code e nos scripts de teste)
- API REST e JSON
- GraphQL
- OpenAPI 3.0.3
- Autenticação por API Key

## 3. Arquitetura

Cada endpoint é um workflow em `workflows/`. Todos chamam o sub-workflow `Moloni GraphQL`, que concentra o pedido ao ERP e a classificação de erros.

A integração segue o seguinte fluxo:

- Mendix → Services Layer (REST/JSON) → Moloni ON (GraphQL/JSON)
- n8n → Services Layer (REST/JSON) → Moloni ON (GraphQL/JSON)

O Mendix é responsável pela gestão dos processos de assistência técnica, enquanto o Moloni ON centraliza os dados comerciais e administrativos.

O workflow de alerta de stock corre na mesma instância n8n e consome a Services Layer através da API REST. Esta instância é, por isso, um ponto único de falha para a API e para o alerta.

## 4. Instalação e configuração

### Requisitos

- Docker (versão testada: `docker.n8n.io/n8nio/n8n:2.46.4`)
- Node.js 22 ou versão compatível, para preparar os workflows e executar os testes
- Acesso à API do Moloni ON
- Conta Brevo com o remetente verificado, para o e-mail do alerta

### Configuração

Na pasta `services-layer`, criar os ficheiros locais e preencher os respetivos valores:

```bash
cp .env.example .env
cp credenciais.exemplo.json credenciais.json
node --env-file=.env scripts/prepararImportacao.js
```

| Variável               | Descrição                                                    |
| ---------------------- | ------------------------------------------------------------ |
| `N8N_ENCRYPTION_KEY`   | Chave que encripta as credenciais guardadas no n8n           |
| `N8N_ENDPOINT_WEBHOOK` | Prefixo dos endpoints; `api` mantém os caminhos `/api/`      |
| `MOLONI_API_URL`       | Endereço da API GraphQL do Moloni ON                         |
| `MOLONI_COMPANY_ID`    | Identificador da empresa no Moloni ON, aplicado aos workflows |
| `ALERTA_EMAIL_REMETENTE` | Remetente dos avisos, verificado no Brevo |
| `ALERTA_EMAIL_GESTOR`  | Destinatário dos avisos                              |

O script grava os workflows prontos a importar em `.importacao/`.

Em `credenciais.json`, as duas credenciais com o cabeçalho `X-API-Key` têm de ter o mesmo valor. A chave do Brevo fica na credencial `Brevo API Key`. Um valor por preencher em `X-API-Key` faz a API falhar com HTTP 500, sem aceitar pedidos.

Os ficheiros `.env` e `credenciais.json` contêm informação sensível e não devem ser publicados no GitHub. Depois de importar, apagar `credenciais.json`.

### Importar e arrancar localmente

```bash
IMAGEM=docker.n8n.io/n8nio/n8n:2.46.4
n8n_cli() {
  docker run --rm --env-file .env -v n8n_dados:/home/node/.n8n \
    -v "$PWD/credenciais.json:/tmp/credenciais.json:ro" \
    -v "$PWD/.importacao:/tmp/workflows:ro" "$IMAGEM" "$@"
}

n8n_cli import:credentials --input=/tmp/credenciais.json
n8n_cli import:workflow --separate --input=/tmp/workflows
for id in SLerroNotificar1 SLmoloniGraphql1 SLapiHealth00001 SLapiProdutos001 SLapiStockTodos1 SLapiStockUm0001 \
  SLapiClientes001 SLapiClienteNovo SLapiFaturaNova1 SLapiFaturaUma01 SLapiFaturaFinal SLapiFaturaPdf01 SLapiVencidas001 \
  SLapiRecibo00001 siq7TIRggv38M2An SLalertaVencidas; do
  n8n_cli publish:workflow --id="$id"
done

docker run -d --name services-layer --env-file .env -p 5678:5678 \
  -v n8n_dados:/home/node/.n8n "$IMAGEM"
```

A Services Layer fica disponível em `http://localhost:5678`. A importação inclui também as automações da secção 5.

### Alojamento em Render free e Supabase

O plano gratuito do Render não tem acesso por shell nem tarefas pontuais, pelo que a importação é feita a partir de um computador, ligado à mesma base de dados. A ordem é importante: uma instância nova aceita a criação do proprietário sem autenticação, e quem a fizer primeiro fica com o controlo do n8n.

1. Criar o projeto no Supabase, retirar os comentários das variáveis `DB_*` em `.env` e preenchê-las com os dados do *session pooler* (porto 5432).
2. Descarregar o certificado do Supabase: `curl -fo supabase-ca.crt https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt`.
3. Arrancar localmente com `docker compose up -d` e criar o proprietário em `http://localhost:5678`, **antes** de criar o serviço no Render.
4. Preparar os workflows com `prepararImportacao.js`, importar, publicar e parar o n8n local:

```bash
n8n_cli() {
  docker compose run --rm --no-deps \
    -v "$PWD/credenciais.json:/tmp/credenciais.json:ro" \
    -v "$PWD/.importacao:/tmp/workflows:ro" n8n "$@"
}

n8n_cli import:credentials --input=/tmp/credenciais.json
n8n_cli import:workflow --separate --input=/tmp/workflows
for id in SLerroNotificar1 SLmoloniGraphql1 SLapiHealth00001 SLapiProdutos001 SLapiStockTodos1 SLapiStockUm0001 \
  SLapiClientes001 SLapiClienteNovo SLapiFaturaNova1 SLapiFaturaUma01 SLapiFaturaFinal SLapiFaturaPdf01 SLapiVencidas001 \
  SLapiRecibo00001 siq7TIRggv38M2An SLalertaVencidas; do
  n8n_cli publish:workflow --id="$id"
done
docker compose down
```

5. Criar o *web service* no Render a partir da imagem `docker.io/n8nio/n8n:2.46.4` (o Render não aceita `docker.n8n.io`), com as variáveis de `.env` (exceto `MOLONI_*` e `ALERTA_*`), as variáveis marcadas «Apenas no Render» e `DB_POSTGRESDB_SSL_CA` com o conteúdo de `supabase-ca.crt`. Deixar o *health check path* vazio: a verificação do Render espera apenas 5 segundos e, durante o arranque, dava o serviço como falhado.

Depois de importar ou publicar novamente, reiniciar o serviço no Render.

Limitações do plano gratuito:

- O serviço adormece ao fim de 15 minutos sem tráfego. Não é usado um *keep-alive*, porque a política de utilização do Render proíbe contornar restrições de utilização. Os avisos diários só são executados se o serviço estiver acordado a essa hora.
- O primeiro pedido depois de adormecer espera pelo arranque do n8n. Durante o arranque, o n8n pode responder HTTP 200 com o texto `n8n is starting up. Please wait`, pelo que os consumidores devem confirmar que receberam JSON e repetir o pedido.
- O n8n atingiu cerca de 494 MB num teste local com o limite de 512 MB do plano.
- Os portos 25, 465 e 587 estão bloqueados, por isso os avisos usam a API HTTP do Brevo.
- Os projetos gratuitos do Supabase podem ser pausados por pouca atividade.

## 5. Endpoints REST implementados

| Método | Endpoint                   | Descrição                                | Autenticação |
| ------ | -------------------------- | ---------------------------------------- | ------------ |
| GET    | `/api/health`              | Verificar o estado da aplicação          | Não          |
| GET    | `/api/produtos`            | Consultar produtos do Moloni ON          | Sim          |
| GET    | `/api/clientes?nif=...`    | Pesquisar clientes por NIF               | Sim          |
| GET    | `/api/produtos/stock`      | Consultar produtos com controlo de stock | Sim          |
| GET    | `/api/produtos/stock-detalhe?id=...` | Consultar stock de um produto  | Sim          |
| POST   | `/api/clientes`            | Criar cliente                            | Sim          |
| POST   | `/api/faturas`             | Criar ou atualizar o rascunho de uma fatura | Sim       |
| GET    | `/api/faturas?id=...`      | Consultar o estado e os totais de uma fatura | Sim      |
| POST   | `/api/faturas/finalizar`   | Finalizar uma fatura (irreversível)      | Sim          |
| GET    | `/api/faturas/pdf?id=...`  | Obter o PDF de uma fatura finalizada     | Sim          |
| POST   | `/api/recibos`             | Registar o pagamento de uma fatura (irreversível) | Sim |
| GET    | `/api/faturas/vencidas`    | Consultar faturas vencidas e por pagar   | Sim          |

O contrato completo da API está documentado no ficheiro `openapi.yaml`.

O stock individual usa um parâmetro de consulta porque o n8n acrescenta o identificador do webhook aos caminhos com parâmetros (`/api/<webhookId>/produtos/:id/stock`).

### Percurso de faturação

1. `GET /api/clientes?nif=...` e, se não existir, `POST /api/clientes`. Guardar `customerId`.
2. `POST /api/faturas`, com a ordem de serviço em `referencia`. Guardar `documentId`. Repetir o pedido com a mesma referência atualiza o rascunho, sem criar outro. Usar referências de comprimento fixo (`OS-2026-001`), porque a pesquisa do Moloni ON é parcial.
3. `POST /api/faturas/finalizar`. O stock é descontado neste momento.
4. `GET /api/faturas/pdf?id=...`.
5. `POST /api/recibos`, quando o cliente pagar. Só aceita faturas finalizadas. Se o pedido ficar sem resposta, consultar a fatura antes de o repetir.

O IVA é o configurado em cada produto no Moloni ON. O estado da fatura é `Rascunho`, `Finalizada`, `Paga` ou `Cancelada`. As faturas e os recibos finalizados não podem ser apagados e contam para o limite mensal de documentos do plano do Moloni ON.

### Automações

Os workflows estão em `../RPA/` e enviam e-mail ao gestor pela API do Brevo:

| Workflow | Quando corre | O que envia |
| --- | --- | --- |
| `workflow-alerta-stock-baixo.json` | Todos os dias às 9h00 | Peças abaixo do stock mínimo |
| `workflow-pagamentos-em-atraso.json` | Todos os dias às 9h05 | Faturas vencidas e por pagar; sem nenhuma, não envia |
| `workflow-erros.json` | Quando outro workflow falha | Workflow, nó e mensagem do erro |

Uma falha do Moloni ON ou da Services Layer faz falhar os avisos diários e gera o e-mail de erro. Nos pedidos do Mendix, os erros classificados do Moloni ON são devolvidos com HTTP 502 e não geram e-mail; apenas os erros inesperados (HTTP 500) o fazem. O aviso corre na mesma instância, pelo que não deteta uma falha total do n8n nem que o serviço está a dormir.

## 6. Autenticação

Os endpoints protegidos exigem uma chave interna enviada através do cabeçalho HTTP:

`X-API-Key`

A verificação é feita pelo Header Auth nativo do nó Webhook. Uma chave em falta ou inválida devolve HTTP 403 com o texto simples `Authorization data is wrong!`, sem `Content-Type` e com o cabeçalho `WWW-Authenticate: Basic`. Se a chave interna não estiver configurada, a API devolve HTTP 500 com o texto simples `No authentication data defined on node!`.

A chave do Moloni ON é utilizada exclusivamente pelo workflow `Moloni GraphQL` e não deve ser transmitida aos consumidores REST.

## 7. Exemplos de utilização

Os exemplos seguintes assumem que o n8n está a funcionar em `localhost:5678` e que a variável `INTERNAL_API_KEY` está definida no terminal.

### Verificar o estado

```bash
curl http://localhost:5678/api/health
```

### Consultar produtos

```bash
curl \
  -H "X-API-Key: $INTERNAL_API_KEY" \
  http://localhost:5678/api/produtos
```

### Pesquisar clientes

```bash
curl \
  -H "X-API-Key: $INTERNAL_API_KEY" \
  "http://localhost:5678/api/clientes?nif=000000000"
```

### Consultar stock

```bash
curl \
  -H "X-API-Key: $INTERNAL_API_KEY" \
  http://localhost:5678/api/produtos/stock
```

### Consultar stock individual

```bash
curl \
  -H "X-API-Key: $INTERNAL_API_KEY" \
  "http://localhost:5678/api/produtos/stock-detalhe?id=363517"
```

Os identificadores apresentados são exemplos da empresa de teste e podem ser diferentes noutros ambientes.

## 8. Tratamento de erros

A Services Layer distingue falhas de autenticação, validação, comunicação e operação provenientes do Moloni ON.

Os erros GraphQL podem surgir mesmo quando o ERP devolve uma resposta HTTP 200. Por este motivo, a Services Layer verifica os erros presentes no corpo da resposta e converte-os em erros REST.

As falhas identificadas pelo workflow `Moloni GraphQL` são devolvidas em JSON, com uma mensagem e um código.

Exemplo:

```json
{
  "erro": "Não foi possível consultar os produtos.",
  "codigo": "MOLONI_AUTENTICACAO"
}
```

Principais códigos utilizados:

| Código                     | Significado                        |
| -------------------------- | ---------------------------------- |
| `MOLONI_AUTENTICACAO`      | Falha de autenticação no Moloni ON |
| `MOLONI_VALIDACAO`         | Dados rejeitados pelo ERP          |
| `MOLONI_OPERACAO`          | Erro de operação GraphQL           |
| `MOLONI_COMUNICACAO`       | Falha de comunicação com o ERP     |
| `MOLONI_HTTP`              | Erro HTTP do ERP                   |
| `MOLONI_RESPOSTA_INVALIDA` | Resposta inválida ou inesperada    |
| `ERRO_INTERNO`             | Erro inesperado, com HTTP 500      |

As operações de criação e de faturação têm ainda códigos próprios, com HTTP 400, 404, 409 ou 503, descritos em `openapi.yaml` (por exemplo, `CLIENTE_EXISTENTE` e `FATURA_NAO_FINALIZADA`). Nos erros `MOLONI_VALIDACAO` e `MOLONI_OPERACAO`, o campo `detalhe` indica o motivo dado pelo Moloni ON.

Os erros classificados provenientes do Moloni ON são atualmente devolvidos com HTTP 502. Alguns erros de validação de parâmetros e respostas inesperadas são tratados diretamente nos workflows dos endpoints, pelo que podem apresentar outro formato JSON.

Diferenças face à versão Express, para além das indicadas nas secções 5 e 6:

- `HEAD /api/health` devolve 404; para monitorização, usar `GET /healthz`.
- Os caminhos distinguem maiúsculas de minúsculas.
- Um caminho inexistente devolve um JSON do próprio n8n.

## 9. Testes realizados

O contrato é verificado com `scripts/testarContrato.js`, contra o simulador `scripts/moloniSimulado.js`, cobrindo respostas de sucesso, validação, autenticação e falhas do Moloni ON:

```bash
node scripts/moloniSimulado.js 4010
node scripts/testarContrato.js http://localhost:5678 "$INTERNAL_API_KEY"
```

Para estes testes, antes de preparar os workflows, `MOLONI_API_URL` deve apontar para o simulador (`http://host.docker.internal:4010/` em Docker) e `MOLONI_COMPANY_ID` deve ser `1`. A credencial do Moloni deve ter o valor `Bearer chave-moloni-simulada`. Para o PDF, definir também `MOLONI_MEDIA_URL` com o endereço do simulador, sem barra final. Usar uma instância n8n separada, para não substituir os workflows da instância partilhada.

Os scripts `testarMoloni.js` e `testarProdutos.js` consultam diretamente o Moloni ON (`node --env-file=.env.moloni scripts/testarMoloni.js`, com `MOLONI_API_URL`, `MOLONI_API_KEY` e `MOLONI_COMPANY_ID` definidos nesse ficheiro local).

Resultados de 27 de dezembro de 2026, com n8n 2.46.4 local:

- Contrato, contra o simulador: 101 de 101 casos.
- Moloni ON real: consultas, criação de um cliente, rascunho, atualização, finalização (Fatura 2026/4), PDF e recibo. O stock do Filtro de ar passou de 8 para 7.
- Automações, contra o simulador do Moloni ON e do Brevo: stock baixo, pagamentos em atraso e e-mail de erro com o Moloni ON a responder HTTP 500.

Os endpoints novos ainda não foram testados no Render.

## 10. Estado de desenvolvimento

### Implementado

- Workflows n8n para os 12 endpoints REST, incluindo clientes, faturas, PDF e recibos.
- Integração com a API GraphQL do Moloni ON.
- Autenticação interna por Header Auth.
- Tratamento e classificação de erros.
- Contrato OpenAPI.
- Avisos por e-mail de stock baixo, de pagamentos em atraso e de erros.

### Em desenvolvimento ou previsto

- Integração completa com os microflows do Mendix.
- Validação dos endpoints novos na instância do Render.

## 11. Segurança

As chaves ficam encriptadas em credenciais do n8n e a chave de encriptação em variável de ambiente, fora do controlo de versões. `N8N_BLOCK_ENV_ACCESS_IN_NODE=true` impede os workflows de lerem as variáveis de ambiente.

As mensagens devolvidas pelos endpoints não expõem as credenciais utilizadas na comunicação com o ERP.

Os workflows da API não guardam dados de execução, porque estes incluiriam os cabeçalhos do pedido (com a chave interna) e os NIF pesquisados.

Durante cerca de um minuto, esses dados permanecem na base de dados até serem removidos pelas variáveis `EXECUTIONS_DATA_HARD_DELETE_BUFFER` e `EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL`, pelo que o acesso à base de dados deve ser protegido.

Quem tiver acesso ao editor do n8n controla os workflows e as credenciais. A conta de proprietário deve ser criada antes de expor a instância (secção 4) e usar uma palavra-passe forte.
