**Dados de teste e matriz de IVA – Moloni ON**

Este documento define os dados de teste e as taxas de IVA a usar nos testes da integração com o Moloni ON (empresa *TecAssist - ProjetoIEOP*, `companyId` 4849). A TecAssist é uma empresa de assistência técnica de informática: manutenção, limpeza e reparação de computadores, incluindo a venda das peças substituídas.

Os IDs indicados foram obtidos e validados no Explorer (https://docs.molonion.pt/explorer) a 27/12/2026. As capturas de ecrã de cada *query* e *mutation* estão na pasta do issue #18. Os resultados marcados como **a validar** ficam por confirmar no próprio teste.

Os pedidos GraphQL completos estão em `exemplos_moloni_graphql.json` e na secção 6.

---

## 1. Dados de referência da conta

| Elemento | ID | Observação |
|---|---|---|
| Empresa | 4849 | TecAssist - ProjetoIEOP |
| Série de documentos | 5832 | Série "2026", usada em faturas e recibos |
| Categoria Serviços | 25020 | |
| Categoria Peças | 25021 | Peças e componentes de computador |
| Unidade | 25114 | Peças, limpezas e deslocações |
| Horas | 25115 | Manutenção à hora |
| País Portugal | 1 | `iso3166_1` = "pt" |
| Dinheiro / Cartão / Transferência | 16417 / 16418 / 16419 | Métodos de pagamento |
| Armazém | 507 | "Armazém teste", obtido com a *query* `warehouses` (secção 6.1) |

---

## 2. Clientes de teste

Os NIF abaixo têm o dígito de controlo válido (secção 3). São usados apenas em testes e não identificam clientes reais da empresa.

| Código | Cliente | NIF | Tipo | `customerId` | Estado | Utilização nos testes |
|---|---|---|---|---|---|---|
| C1 | Consumidor final | sem NIF (`vat: null`; 999999990 na AT) | Particular sem NIF | 415137 | Existe (n.º 1) | Vendas ao balcão sem identificação do cliente |
| C2 | Cliente Teste API | 123456789 | Particular | 630757 | Existe (n.º 3) | Pesquisa por NIF e faturação a particular |
| C3 | Empresa Teste, Lda | 500000000 | Empresa portuguesa | 658253 | Criado (n.º 5) | Faturação a empresa e alerta de stock |
| C4 | Particular Teste 2 | 234567899 | Particular | 658256 | Criado (n.º 6) | Cliente novo criado a partir do Mendix |
| C5 | Cliente UE Teste, S.L. | ESB12345674 (fictício) | Empresa espanhola | *a criar* | Opcional | Serviço isento com o motivo M40 |

Existem também na conta o cliente 658096 "Cliente Teste Endpoints" (n.º 4, NIF 100000010), criado nos testes da Services Layer, e o cliente 658257 "Teste NIF invalido" (n.º 7), criado no teste da secção 3.2.

O cliente 420930 ("goncalo costa", NIF `seuNIF_testes_API`) foi criado no início da exploração com a indicação do suporte do Moloni. Não deve ser usado nos testes automáticos porque o NIF não é numérico.

---

## 3. NIF válidos e inválidos

### 3.1 Regra de validação

O NIF português tem 9 dígitos. O 9.º dígito é de controlo (módulo 11):

1. Multiplicar os 8 primeiros dígitos pelos pesos 9, 8, 7, 6, 5, 4, 3 e 2 e somar.
2. Calcular `resto = soma mod 11`.
3. Se o resto for 0 ou 1, o dígito de controlo é 0. Caso contrário, é `11 − resto`.

Exemplo com 123456789: 1×9 + 2×8 + 3×7 + 4×6 + 5×5 + 6×4 + 7×3 + 8×2 = 156. 156 mod 11 = 2. 11 − 2 = **9**, logo o NIF é válido.

A Services Layer deve validar o NIF antes de chamar o `customerCreate`, para não depender da validação do ERP.

### 3.2 Casos de teste de NIF

| NIF | Válido? | Motivo | Resultado esperado |
|---|---|---|---|
| 123456789 | Sim | Dígito de controlo correto | Cliente C2 encontrado |
| 500000000 | Sim | Dígito de controlo correto | Cliente criado (C3) |
| 234567899 | Sim | Dígito de controlo correto | Cliente criado (C4) |
| 999999990 | Sim | NIF genérico de consumidor final | Cliente C1 |
| 123456780 | Não | Dígito de controlo errado | Rejeitado pela Services Layer (HTTP 400) |
| 12345678 | Não | Só 8 dígitos | Rejeitado pela Services Layer (HTTP 400) |
| 12345678A | Não | Contém letras | Rejeitado pela Services Layer (HTTP 400) |
| 987654322 | Sim | Válido, mas não existe no ERP | Pesquisa devolve lista vazia (cliente inexistente) |

**Validado:** o Moloni ON **não valida o NIF**. O `customerCreate` com o NIF 123456780 foi aceite sem erros (customerId 658257), tal como o cliente 420930 com um valor não numérico. A validação na Services Layer é, por isso, obrigatória.

---

## 4. Produtos e stock

### 4.1 Catálogo de teste

| Código | Produto | Referência | Tipo | Preço s/ IVA | IVA | Stock inicial | Stock mínimo | `productId` | Estado |
|---|---|---|---|---|---|---|---|---|---|
| P1 | Ventoinha de CPU (antes "Filtro de ar") | dr | Peça (type 1) | 12,00 € | 23% | 7 | 0 | 363517 | Renomeado |
| P2 | Deslocação ao cliente | SRV-DESLOC-01 | Serviço (type 2) | 15,00 € | 23% | — | — | 557306 | Existe |
| P3 | Manutenção informática (hora) (antes "Mão de Obra") | dq | Serviço (type 2) | 30,00 € / h | 23% | — | — | 363504 | Renomeado |
| P4 | Cabo SATA | PEC-SATA-01 | Peça (type 1) | 8,50 € | 23% | 20 | 5 | 638887 | Criado |
| P5 | Disco SSD 500 GB | PEC-SSD-500 | Peça (type 1) | 85,00 € | 23% | 2 | 3 | 638888 | Criado |
| P6 | Pasta térmica | PEC-PASTA-01 | Peça (type 1) | 4,20 € | 23% | 0 | 2 | 638889 | Criado |
| P7 | Limpeza interna de computador | SRV-LIMP-01 | Serviço (type 2) | 25,00 € | 23% | — | — | 638890 | Criado |
| P8 | Memória RAM 8 GB DDR4 (antes "Termóstato") | ds | Peça (type 1) | 25,00 € | 23% | 10 | 0 | 363520 | Renomeado |
| P9 | Pilha CMOS CR2032 (antes "Fusível 10A") | dt | Peça (type 1) | 2,00 € | 23% | 10 | 0 | 363526 | Renomeado |

O produto 361301 "Produto predefinido" vem com a conta e não é usado nos testes.

Notas sobre o stock:

- **P1, P3, P8 e P9** já existiam no Moloni com nomes do tema antigo e foram renomeados com `productUpdate` (secção 6.3). Os documentos já finalizados, como a fatura n.º 3, mantêm o nome antigo.
- **P1:** o stock era 10 no início da exploração e está em **7**, o que confirma que as faturas finalizadas abatem o stock (três unidades vendidas em faturas da série 2026).
- **P4 (cabo SATA)** tem stock suficiente e serve para vendas normais.
- **P5 (disco SSD)** fica abaixo do mínimo depois de uma venda, por isso deve gerar o alerta de stock do n8n.
- **P6 (pasta térmica)** começa sem stock e serve para testar uma venda sem existências.

### 4.2 Inventário atual

A tabela 4.1 reflete o inventário obtido com a *query* da secção 6.2 depois das alterações (27/12/2026): 10 produtos, 6 deles com controlo de stock, todos no armazém 507.

---

## 5. Matriz de IVA

### 5.1 Taxas em vigor em Portugal (2026)

| Taxa | Continente | Madeira | Açores |
|---|---|---|---|
| Normal | 23% | 22% | 16% |
| Intermédia | 13% | 12% | 9% |
| Reduzida | 6% | 4% | 4% |

A TecAssist está no Continente, por isso os testes usam apenas as taxas do Continente. As taxas regionais ficam documentadas como limitação: só seriam necessárias se a empresa tivesse estabelecimento nas regiões autónomas.

### 5.2 Taxas configuradas no Moloni ON

| `taxId` | Nome no Moloni | Valor | Usar nos testes? |
|---|---|---|---|
| **26090** | IVA Normal | 23% | **Sim, taxa por omissão** |
| 26091 | IVA Intermédio | 13% | Só no teste de alteração de taxa |
| 26092 | IVA Reduzido | 6% | Só no teste de alteração de taxa |
| 25849 | Padrão 21 | 21% | **Não** |
| 25850 | Reduzida 10 | 10% | **Não** |
| 25851 | Reduzida 4 | 4% | **Não** |

As taxas 25849, 25850 e 25851 (21%, 10% e 4%) vinham pré-configuradas na conta de testes e não correspondem às taxas do Continente. A integração nunca as deve enviar.

### 5.3 IVA por tipo de linha

| Tipo de linha | Exemplo | Taxa | `taxId` | Motivo de isenção |
|---|---|---|---|---|
| Peça de computador vendida em Portugal | P1, P4, P5, P6 | 23% | 26090 | — |
| Manutenção à hora em Portugal | P3 | 23% | 26090 | — |
| Limpeza de computador em Portugal | P7 | 23% | 26090 | — |
| Deslocação em Portugal | P2 | 23% | 26090 | — |
| Serviço a empresa de outro Estado-Membro (B2B) | P3 para C5 | 0% (autoliquidação pelo cliente) | sem taxa | M40 *(a validar)* |
| Peça enviada a empresa de outro Estado-Membro | P4 para C5 | 0% (isento) | sem taxa | M16 *(a validar)* |
| Operação não sujeita | — | 0% | sem taxa | M99 |

Regras para a integração:

- **Indicar sempre o IVA na linha.** O relatório intermédio mostrou que o imposto associado ao produto não garante a taxa aplicada na fatura. Cada linha do `invoiceCreate` deve levar `taxes: [{ taxId: 26090 }]`.
- **Usar `exemptionReason` nas linhas sem IVA.** Linhas com 0% levam este campo com o código do motivo (por exemplo, "M40"). O formato exato aceite pelo Moloni ON está por validar.
- **Limite do consumidor final.** Faturas ao consumidor final (C1) sem NIF não devem passar de 1 000 €. Acima desse valor, a Services Layer deve pedir o NIF do cliente.

### 5.4 Totais esperados nos cenários de teste

| Cenário | Cliente | Linhas | Base | IVA | Total | Stock depois |
|---|---|---|---|---|---|---|
| T1 – Limpeza ao balcão com troca de ventoinha | C1 | 1× P7 + 1× P1 | 37,00 € | 8,51 € | **45,51 €** | P1: 7 → 6 |
| T2 – Manutenção em casa de particular | C2 | 1 h P3 + 2× P4 | 47,00 € | 10,81 € | **57,81 €** | P4: 20 → 18 |
| T3 – Troca de disco numa empresa | C3 | 1× P5 | 85,00 € | 19,55 € | **104,55 €** | P5: 2 → 1 (alerta n8n) |
| T4 – Peça sem stock | C2 | 1× P6 | 4,20 € | 0,97 € | **5,17 €** | P6: 0 → ? *(a validar)* |
| T5 – Serviço UE isento | C5 | 1 h P3 (M40) | 30,00 € | 0,00 € | **30,00 €** | — |
| T6 – Limite consumidor final | C1 | 12× P5 | 1 020,00 € | 234,60 € | 1 254,60 € | Pedido rejeitado pela Services Layer |
| T7 – Alteração de taxa | C2 | 1× P2 com 13% | 15,00 € | 1,95 € | **16,95 €** | — (só em rascunho) |

Os cenários T1, T2 e T3 só alteram o stock com a fatura finalizada (`status: 1`). Uma fatura finalizada é definitiva e não pode ser apagada. Os cenários T4, T5 e T7 devem ser feitos em rascunho (`status: 0`), exceto se o objetivo for confirmar o stock.

---

## 6. Pedidos para preparar os dados

Todos os pedidos são enviados para `https://api.molonion.pt/v1` com o *header* `{"Authorization": "Bearer <chave API>"}`.

### 6.1 Armazéns

```graphql
query ($companyId: Int!) {
  warehouses(companyId: $companyId) {
    errors { field msg }
    data { warehouseId name isDefault }
  }
}
```

```json
{ "companyId": 4849 }
```

### 6.2 Inventário dos produtos

```graphql
query ($companyId: Int!) {
  products(companyId: $companyId) {
    errors { field msg }
    data {
      productId name reference type price hasStock stock
      warehouses { warehouseId stock minStock }
      taxes { tax { taxId name value } }
    }
  }
}
```

```json
{ "companyId": 4849 }
```

### 6.3 Renomear P1 e P3

```graphql
mutation ($companyId: Int!, $data: ProductUpdate!) {
  productUpdate(companyId: $companyId, data: $data) {
    errors { field msg }
    data { productId name reference }
  }
}
```

```json
{ "companyId": 4849, "data": { "productId": 363517, "name": "Ventoinha de CPU" } }
```

O mesmo pedido foi usado para P3 (363504, "Manutenção informática (hora)"), P8 (363520, "Memória RAM 8 GB DDR4") e P9 (363526, "Pilha CMOS CR2032").

### 6.4 Criar as peças P4, P5 e P6 e o serviço P7

Executado uma vez por produto, com o armazém 507.

```graphql
mutation ($companyId: Int!, $data: ProductInsert!) {
  productCreate(companyId: $companyId, data: $data) {
    errors { field msg }
    data { productId name reference hasStock stock }
  }
}
```

```json
{
  "companyId": 4849,
  "data": {
    "name": "Cabo SATA",
    "reference": "PEC-SATA-01",
    "type": 1,
    "productCategoryId": 25021,
    "measurementUnitId": 25114,
    "price": 8.5,
    "hasStock": true,
    "warehouseId": 507,
    "warehouses": [{ "warehouseId": 507, "stock": 20, "minStock": 5 }],
    "taxes": [{ "taxId": 26090, "ordering": 1 }],
    "productAT": { "productType": "P" }
  }
}
```

| Peça | name | reference | price | stock | minStock |
|---|---|---|---|---|---|
| P5 | Disco SSD 500 GB | PEC-SSD-500 | 85.0 | 2 | 3 |
| P6 | Pasta térmica | PEC-PASTA-01 | 4.2 | 0 | 2 |

`productAT.productType` "P" significa mercadoria/produto (nos serviços é "S").

P7 é um serviço, sem stock:

```json
{
  "companyId": 4849,
  "data": {
    "name": "Limpeza interna de computador",
    "reference": "SRV-LIMP-01",
    "type": 2,
    "productCategoryId": 25020,
    "measurementUnitId": 25114,
    "price": 25.0,
    "taxes": [{ "taxId": 26090, "ordering": 1 }],
    "productAT": { "productType": "S" }
  }
}
```

### 6.5 Criar os clientes C3 e C4

```graphql
mutation ($companyId: Int!, $data: CustomerInsert!) {
  customerCreate(companyId: $companyId, data: $data) {
    errors { field msg }
    data { customerId number name vat }
  }
}
```

```json
{
  "companyId": 4849,
  "data": {
    "number": "5",
    "name": "Empresa Teste, Lda",
    "vat": "500000000",
    "email": "empresa.teste@exemplo.pt",
    "countryId": 1,
    "languageId": 1,
    "address": "Avenida do Atlântico, 100",
    "city": "Viana do Castelo",
    "zipCode": "4900-000"
  }
}
```

Para C4 foi usado `"number": "6"`, `"name": "Particular Teste 2"`, `"vat": "234567899"` e `"email": "particular.teste2@exemplo.pt"`. O número 4 já estava ocupado: confirmar sempre o próximo com `customerNextNumber` antes de criar um cliente.

---

## 7. Fontes

- Moloni ON – API Reference e Explorer: https://docs.molonion.pt
- Moloni ON – Products: Overview & Creation: https://docs.molonion.pt/guides/products/overviewAndCreation
- Moloni ON – Creating an Invoice: https://docs.molonion.pt/guides/documents/creatingAnInvoice
- PwC – Guia Fiscal 2026, IVA: https://www.pwc.pt/pt/pwcinforfisco/guia-fiscal/2026/iva.html
- Autoridade Tributária – Tabela de códigos de motivo de isenção: https://info.portaldasfinancas.gov.pt/pt/apoio_contribuinte/Faturacao/Fatcorews/Documents/Tabela_Codigos_Motivo_Isencao.pdf
- Vendus – Motivos de isenção do IVA em 2026: https://www.vendus.pt/blog/motivos-isencao-iva/
