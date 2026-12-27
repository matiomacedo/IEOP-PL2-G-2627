// Testes de contrato da Services Layer, contra o simulador do Moloni ON.
// Uso: node scripts/testarContrato.js <URL base> <X-API-Key> [URL do simulador]
const assert = require("node:assert/strict");

const [BASE, CHAVE, SIMULADOR = "http://localhost:4010"] = process.argv.slice(2);

if (!BASE || !CHAVE) {
  console.error("Uso: node scripts/testarContrato.js <URL base> <X-API-Key> [URL do simulador]");
  process.exit(2);
}

const FILTRO = { productId: 1, name: "Filtro de ar", reference: "dr" };
const PRECO = { preco: 12, taxId: 23, taxaIVA: 23, warehouseId: 507 };
const STOCK = { ...FILTRO, stockAtual: 10, stockMinimo: 15, ...PRECO };
// Resposta do Header Auth nativo do n8n: texto simples, igual para chave em falta ou errada.
const ERRO_CHAVE = "Authorization data is wrong!";
const ERRO_INTERNO = { erro: "Ocorreu um erro interno no servidor.", codigo: "ERRO_INTERNO" };
const ERRO_PRODUTOS = "Não foi possível consultar os produtos.";

const VENCIDA = {
  documentId: 101, numero: 101, estado: "Finalizada", referencia: "VENCIDA", customerId: 7, cliente: "Cliente de Teste",
  dataEmissao: "2026-01-01T10:00:00.000Z", dataVencimento: "2026-01-31",
  totalSemIVA: 12, totalIVA: 2.76, totalComIVA: 14.76, valorPago: 0, valorEmFalta: 14.76,
};
const CLIENTE_NOVO = { nif: "501442600", nome: "Cliente Novo", email: "cliente@example.com" };
const FATURA_NOVA = { customerId: 7, referencia: "OS-1", linhas: [{ productId: 1, quantidade: 2, warehouseId: 507 }] };
const invalido = (erro) => ({ erro, codigo: "PEDIDO_INVALIDO" });
const NAO_CRIOU = "Não foi possível criar a fatura.";

// Compara só os campos indicados, porque as datas variam.
const contem = (esperado) => (corpo) => {
  for (const [campo, valor] of Object.entries(esperado)) assert.deepEqual(corpo[campo], valor, campo);
};
const linha = (dados) => ({ ...FATURA_NOVA, linhas: [{ productId: 1, quantidade: 1, ...dados }] });

// Casos com um sétimo elemento são pedidos POST com esse corpo. A ordem importa: usam o estado do simulador.
const casosFaturacao = [
  ["criar cliente", "ok", "/api/clientes", CHAVE, 201, { customerId: 101, name: "Cliente Novo", vat: "501442600", number: "3" }, CLIENTE_NOVO],
  ["cliente repetido", "ok", "/api/clientes", CHAVE, 409, {
    erro: "Já existe um cliente com este NIF.",
    codigo: "CLIENTE_EXISTENTE",
    cliente: { customerId: 101, name: "Cliente Novo", vat: "501442600", number: "3" },
  }, CLIENTE_NOVO],
  ["criar cliente sem chave", "ok", "/api/clientes", null, 403, ERRO_CHAVE, CLIENTE_NOVO],
  ["criar cliente com NIF inválido", "ok", "/api/clientes", CHAVE, 400, invalido("O campo nif deve ser um NIF português válido."), { ...CLIENTE_NOVO, nif: "501442601" }],
  ["criar cliente sem nome", "ok", "/api/clientes", CHAVE, 400, invalido("O campo nome é obrigatório."), { nif: "501442600" }],
  ["criar cliente com e-mail inválido", "ok", "/api/clientes", CHAVE, 400, invalido("O campo email é inválido."), { ...CLIENTE_NOVO, email: "x" }],

  ["criar rascunho", "ok", "/api/faturas", CHAVE, 201, contem({
    documentId: 204, numero: null, estado: "Rascunho", referencia: "OS-1", totalSemIVA: 24, totalIVA: 5.52, totalComIVA: 29.52, valorEmFalta: 29.52,
  }), FATURA_NOVA],
  ["repetir a referência atualiza o rascunho", "ok", "/api/faturas", CHAVE, 200, contem({ documentId: 204, totalSemIVA: 9, totalComIVA: 11.07 }), {
    ...FATURA_NOVA, descontoGlobal: 10, linhas: [{ productId: 1, quantidade: 1, preco: 20, desconto: 50 }],
  }],
  ["fatura sem cliente", "ok", "/api/faturas", CHAVE, 400, invalido("O campo customerId deve ser um número inteiro positivo."), { ...FATURA_NOVA, customerId: "7" }],
  ["fatura sem referência", "ok", "/api/faturas", CHAVE, 400, invalido("O campo referencia é obrigatório e tem no máximo 50 caracteres."), { ...FATURA_NOVA, referencia: " " }],
  ["fatura sem linhas", "ok", "/api/faturas", CHAVE, 400, invalido("A fatura deve ter pelo menos uma linha."), { ...FATURA_NOVA, linhas: [] }],
  ["linha sem quantidade", "ok", "/api/faturas", CHAVE, 400, invalido("Linha 1: quantidade deve ser um número maior que zero."), linha({ quantidade: 0 })],
  ["linha com preço negativo", "ok", "/api/faturas", CHAVE, 400, invalido("Linha 1: preco deve ser um número igual ou superior a zero."), linha({ preco: -1 })],
  ["linha com desconto inválido", "ok", "/api/faturas", CHAVE, 400, invalido("Linha 1: desconto deve estar entre 0 e 100."), linha({ desconto: 101 })],
  ["fatura de cliente inexistente", "ok", "/api/faturas", CHAVE, 502, {
    erro: NAO_CRIOU, codigo: "MOLONI_OPERACAO", detalhe: "customerId: The customer provided does not exist for this company",
  }, { ...FATURA_NOVA, referencia: "OS-2", customerId: 999 }],

  ["referência ambígua não cria fatura", "ok", "/api/faturas", CHAVE, 409, {
    erro: "Existem demasiadas faturas com referências semelhantes. Use uma referência mais específica.", codigo: "REFERENCIA_AMBIGUA",
  }, { ...FATURA_NOVA, referencia: "AMBIGUA" }],

  ["PDF de um rascunho", "ok", "/api/faturas/pdf?id=204", CHAVE, 409, {
    erro: "Só é possível obter o PDF de uma fatura finalizada.", codigo: "FATURA_NAO_FINALIZADA",
  }],
  ["recibo de um rascunho", "ok", "/api/recibos", CHAVE, 409, {
    erro: "Só é possível criar o recibo de uma fatura finalizada.", codigo: "FATURA_NAO_FINALIZADA",
  }, { documentId: 204, metodo: "Dinheiro" }],
  ["finalizar", "ok", "/api/faturas/finalizar", CHAVE, 200, contem({ documentId: 204, numero: 204, estado: "Finalizada" }), { documentId: 204 }],
  ["finalizar de novo não tem efeito", "ok", "/api/faturas/finalizar", CHAVE, 200, contem({ documentId: 204, estado: "Finalizada" }), { documentId: 204 }],
  ["finalizar uma fatura cancelada", "ok", "/api/faturas/finalizar", CHAVE, 409, { erro: "A fatura está cancelada.", codigo: "FATURA_CANCELADA" }, { documentId: 103 }],
  ["finalizar uma fatura inexistente", "ok", "/api/faturas/finalizar", CHAVE, 404, { erro: "Fatura não encontrada.", codigo: "FATURA_INEXISTENTE" }, { documentId: 9 }],
  ["finalizar sem identificador", "ok", "/api/faturas/finalizar", CHAVE, 400, invalido("O campo documentId deve ser um número inteiro positivo."), {}],
  ["criar fatura com referência já finalizada", "ok", "/api/faturas", CHAVE, 409, {
    erro: "Já existe uma fatura finalizada com esta referência.", codigo: "FATURA_JA_FINALIZADA", documentId: 204,
  }, FATURA_NOVA],

  ["consultar fatura", "ok", "/api/faturas?id=101", CHAVE, 200, VENCIDA],
  ["consultar fatura cancelada", "ok", "/api/faturas?id=103", CHAVE, 200, contem({ estado: "Cancelada" })],
  ["consultar fatura inexistente", "ok", "/api/faturas?id=9", CHAVE, 404, { erro: "Fatura não encontrada.", codigo: "FATURA_INEXISTENTE" }],
  ["consultar fatura sem identificador", "ok", "/api/faturas", CHAVE, 400, invalido("O identificador da fatura deve ser um número inteiro positivo.")],
  ["faturas vencidas", "ok", "/api/faturas/vencidas", CHAVE, 200, { total: 1, faturas: [VENCIDA] }],

  ["PDF", "ok", "/api/faturas/pdf?id=101", CHAVE, 200, "%PDF-1.4 simulado"],
  ["PDF que não fica pronto", "pdf_nunca_pronto", "/api/faturas/pdf?id=101", CHAVE, 503, {
    erro: "O PDF ainda está a ser gerado. Tente novamente dentro de alguns segundos.", codigo: "PDF_NAO_PRONTO",
  }],
  ["PDF com falha no download", "pdf_sem_ficheiro", "/api/faturas/pdf?id=101", CHAVE, 502, {
    erro: "Não foi possível descarregar o PDF da fatura.", codigo: "MOLONI_COMUNICACAO",
  }],

  ["recibo com método inválido", "ok", "/api/recibos", CHAVE, 400, {
    erro: "Método de pagamento inválido. Valores aceites: Dinheiro, Transferência bancária.", codigo: "METODO_INVALIDO",
  }, { documentId: 101, metodo: "Cheque" }],
  ["recibo acima do valor em falta", "ok", "/api/recibos", CHAVE, 400, {
    erro: "O valor deve ser superior a zero e não pode exceder o que falta pagar (14.76 €).", codigo: "VALOR_INVALIDO",
  }, { documentId: 101, metodo: "Dinheiro", valor: 14.77 }],
  ["recibo parcial", "ok", "/api/recibos", CHAVE, 201, contem({ documentId: 501, valor: 4.76, estadoFatura: "Finalizada" }), { documentId: 101, metodo: "dinheiro", valor: 4.76 }],
  ["recibo do restante", "ok", "/api/recibos", CHAVE, 201, contem({ documentId: 502, valor: 10, metodo: "Dinheiro", faturaDocumentId: 101, estadoFatura: "Paga" }), { documentId: 101, metodo: "Dinheiro" }],
  ["recibo de uma fatura paga", "ok", "/api/recibos", CHAVE, 409, { erro: "A fatura já está paga.", codigo: "FATURA_JA_PAGA" }, { documentId: 101, metodo: "Dinheiro" }],
  ["fatura fica paga", "ok", "/api/faturas?id=101", CHAVE, 200, contem({ estado: "Paga", valorPago: 14.76, valorEmFalta: 0 })],
  ["sem faturas vencidas", "ok", "/api/faturas/vencidas", CHAVE, 200, { total: 0, faturas: [] }],

  ...[
    ["/api/clientes", "Não foi possível criar o cliente.", CLIENTE_NOVO],
    ["/api/faturas", NAO_CRIOU, FATURA_NOVA],
    ["/api/faturas/finalizar", "Não foi possível finalizar a fatura.", { documentId: 101 }],
    ["/api/recibos", "Não foi possível criar o recibo.", { documentId: 101, metodo: "Dinheiro" }],
    ["/api/faturas?id=101", "Não foi possível consultar a fatura."],
    ["/api/faturas/vencidas", "Não foi possível consultar as faturas vencidas."],
    ["/api/faturas/pdf?id=101", "Não foi possível obter o PDF da fatura."],
  ].flatMap(([caminho, erro, pedido]) => [
    [`Moloni indisponível: ${pedido ? "POST" : "GET"} ${caminho}`, "http_500", caminho, CHAVE, 502, { erro, codigo: "MOLONI_HTTP" }, pedido],
    [`resposta inesperada: ${pedido ? "POST" : "GET"} ${caminho}`, "dados_inesperados", caminho, CHAVE, 502, {
      erro: "Resposta inesperada do Moloni ON.", codigo: "MOLONI_RESPOSTA_INVALIDA",
    }, pedido],
    [`erro inesperado: ${pedido ? "POST" : "GET"} ${caminho}`, "graphql_malformado", caminho, CHAVE, 500, ERRO_INTERNO, pedido],
    [`sem chave: ${pedido ? "POST" : "GET"} ${caminho}`, "ok", caminho, null, 403, ERRO_CHAVE, pedido],
  ]),
];

const casos = [
  ["estado sem autenticação", "ok", "/api/health", null, 200, { status: "ok", service: "gestao-assistencia-integracao" }],
  ["produtos", "ok", "/api/produtos", CHAVE, 200, {
    total: 2,
    produtos: [
      { ...FILTRO, hasStock: true, ...PRECO },
      { productId: 2, name: "Mão de Obra", reference: "mo", hasStock: false, preco: 30, taxId: null, taxaIVA: null, warehouseId: null },
    ],
  }],
  ["stock exclui artigos sem stock", "ok", "/api/produtos/stock", CHAVE, 200, { total: 1, produtos: [STOCK] }],
  ["stock de um produto", "ok", "/api/produtos/stock-detalhe?id=1", CHAVE, 200, {
    productId: 1,
    name: "Filtro de ar",
    hasStock: true,
    stockAtual: 10,
    stockMinimo: 15,
    armazens: [{ warehouseId: 507, stockAtual: 10, stockMinimo: 15 }],
  }],
  ["cliente por NIF, sem espaços", "ok", "/api/clientes?nif=%20123456789%20", CHAVE, 200, {
    total: 1,
    clientes: [{ customerId: 7, name: "Cliente de Teste", vat: "123456789", number: "2" }],
  }],
  ["cliente inexistente", "ok", "/api/clientes?nif=000000000", CHAVE, 200, { total: 0, clientes: [] }],
  ["identificador inválido", "ok", "/api/produtos/stock-detalhe?id=abc", CHAVE, 400, {
    erro: "O identificador do produto deve ser um número inteiro positivo.",
  }],
  ["identificador zero", "ok", "/api/produtos/stock-detalhe?id=0", CHAVE, 400, {
    erro: "O identificador do produto deve ser um número inteiro positivo.",
  }],
  ["identificador em falta", "ok", "/api/produtos/stock-detalhe", CHAVE, 400, {
    erro: "O identificador do produto deve ser um número inteiro positivo.",
  }],
  ["produto inexistente", "ok", "/api/produtos/stock-detalhe?id=999", CHAVE, 404, { erro: "Produto não encontrado." }],
  ["NIF em falta", "ok", "/api/clientes", CHAVE, 400, { erro: "O parâmetro nif é obrigatório." }],
  ["NIF vazio", "ok", "/api/clientes?nif=%20", CHAVE, 400, { erro: "O parâmetro nif é obrigatório." }],
  ["chave em falta", "ok", "/api/produtos", null, 403, ERRO_CHAVE],
  ["chave errada", "ok", "/api/produtos", "chave-errada", 403, ERRO_CHAVE],
  ["identificador acima de Int", "ok", "/api/produtos/stock-detalhe?id=2147483648", CHAVE, 502, {
    erro: "Não foi possível consultar o stock do produto.",
    codigo: "MOLONI_OPERACAO",
  }],
  ["erro inesperado", "graphql_malformado", "/api/produtos", CHAVE, 500, ERRO_INTERNO],
  ["erro inesperado no stock", "graphql_malformado", "/api/produtos/stock", CHAVE, 500, ERRO_INTERNO],
  ["erro inesperado num produto", "graphql_malformado", "/api/produtos/stock-detalhe?id=1", CHAVE, 500, ERRO_INTERNO],
  ["erro inesperado nos clientes", "graphql_malformado", "/api/clientes?nif=1", CHAVE, 500, ERRO_INTERNO],
  ...[
    ["/api/produtos", "dados_inesperados"],
    ["/api/produtos/stock", "dados_inesperados"],
    ["/api/clientes?nif=1", "dados_inesperados"],
  ].map(([caminho, modo]) => [`resposta inesperada: ${caminho}`, modo, caminho, CHAVE, 502, {
    erro: "Resposta inesperada do Moloni ON.",
  }]),
  ...[
    ["/api/produtos/stock", "Não foi possível consultar o stock dos produtos."],
    ["/api/produtos/stock-detalhe?id=1", "Não foi possível consultar o stock do produto."],
    ["/api/clientes?nif=1", "Não foi possível consultar os clientes."],
  ].map(([caminho, erro]) => [`Moloni indisponível: ${caminho}`, "http_500", caminho, CHAVE, 502, {
    erro,
    codigo: "MOLONI_HTTP",
  }]),
  ...[
    ["graphql_autenticacao", "MOLONI_AUTENTICACAO"],
    ["graphql_validacao", "MOLONI_VALIDACAO"],
    ["graphql_operacao", "MOLONI_OPERACAO"],
    ["http_401", "MOLONI_AUTENTICACAO"],
    ["http_403", "MOLONI_AUTENTICACAO"],
    ["http_500", "MOLONI_HTTP"],
    ["json_invalido", "MOLONI_RESPOSTA_INVALIDA"],
    ["sem_dados", "MOLONI_RESPOSTA_INVALIDA"],
    ["sem_ligacao", "MOLONI_COMUNICACAO"],
  ].map(([modo, codigo]) => [`Moloni: ${modo}`, modo, "/api/produtos", CHAVE, 502, { erro: ERRO_PRODUTOS, codigo }]),
  ...casosFaturacao,
];

async function definirModo(modo) {
  await fetch(`${SIMULADOR}/__modo`, { method: "POST", body: JSON.stringify({ modo }) });
}

async function executar() {
  let falhas = 0;
  await fetch(`${SIMULADOR}/__repor`, { method: "POST" });

  for (const [nome, modo, caminho, chave, estado, corpo, pedido] of casos) {
    await definirModo(modo);
    const headers = chave ? { "X-API-Key": chave } : {};
    const resposta = await fetch(BASE + caminho, pedido
      ? { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(pedido) }
      : { headers });
    const texto = await resposta.text();

    try {
      assert.equal(resposta.status, estado);
      if (typeof corpo === "function") corpo(JSON.parse(texto));
      else assert.deepEqual(typeof corpo === "string" ? texto : JSON.parse(texto), corpo);
      console.log(`ok    ${nome}`);
    } catch {
      falhas += 1;
      console.log(`FALHA ${nome}: esperado ${estado} ${JSON.stringify(corpo) ?? "(campos)"}; obtido ${resposta.status} ${texto.slice(0, 200)}`);
    }
  }

  await definirModo("ok");
  console.log(`\n${casos.length - falhas}/${casos.length} casos passaram`);
  process.exit(falhas ? 1 : 0);
}

executar();
