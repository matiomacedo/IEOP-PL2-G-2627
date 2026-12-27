// Simulador local da API GraphQL do Moloni ON, apenas para testes de contrato.
// Uso: node scripts/moloniSimulado.js [porta]
// O modo de resposta muda com POST /__modo {"modo":"..."}.
const http = require("node:http");

const PORTA = Number(process.argv[2]) || 4010;
const CHAVE_ESPERADA = "chave-moloni-simulada";
const EMPRESA_ESPERADA = 1;
const INT_MAXIMO = 2147483647;

const PRODUTOS = [
  { productId: 1, name: "Filtro de ar", reference: "dr", hasStock: true, stock: 10, minStock: 15, price: 12, warehouse: { warehouseId: 507 }, taxes: [{ tax: { taxId: 23, value: 23, type: 1 } }] },
  { productId: 2, name: "Mão de Obra", reference: "mo", hasStock: false, stock: 0, minStock: 0, price: 30, warehouse: null, taxes: [] },
];
const CLIENTES = [{ customerId: 7, name: "Cliente de Teste", vat: "123456789", number: "2" }];
const METODOS = [{ paymentMethodId: 1, name: "Dinheiro" }, { paymentMethodId: 3, name: "Transferência bancária" }];

function novaFatura(documentId, dados) {
  return {
    documentId, number: documentId, status: 0, nullified: false, date: "2026-01-01T10:00:00.000Z", expirationDate: "2026-01-31",
    totalValue: 14.76, taxesValue: 2.76, reconciledValue: 0, customerId: 7, entityName: "Cliente de Teste", ourReference: null, ...dados,
  };
}

let faturas;
let clientes;
let ultimoRecibo;
let tentativasToken;

function repor() {
  faturas = [
    novaFatura(101, { status: 1, ourReference: "VENCIDA" }),
    novaFatura(102, { status: 1, ourReference: "PAGA", reconciledValue: 14.76 }),
    novaFatura(103, { status: 1, ourReference: "CANCELADA", nullified: true }),
    novaFatura(104, { status: 1, ourReference: "NO-PRAZO", expirationDate: "2999-12-31" }),
  ];
  clientes = [...CLIENTES];
  ultimoRecibo = 500;
  tentativasToken = 0;
}
repor();

const erroDe = (field, msg) => ({ errors: [{ field, msg }], data: null });
const comFalta = (f) => f && { ...f, remainingReconciledValue: Math.round((f.totalValue - f.reconciledValue) * 100) / 100 };

function gravarFatura(fatura, data) {
  Object.assign(fatura, data);
  if (data.products) {
    const semIVA = data.products.reduce((total, linha) => {
      const produto = PRODUTOS.find((p) => p.productId === linha.productId);
      return total + (linha.price ?? produto.price) * linha.qty * (1 - (linha.discount ?? 0) / 100);
    }, 0) * (1 - (data.globalDiscount ?? 0) / 100);
    fatura.taxesValue = semIVA * 0.23;
    fatura.totalValue = semIVA + fatura.taxesValue;
  }
  return { errors: [], data: comFalta(fatura) };
}

// Operações de faturação. Uma consulta pode pedir várias.
function dadosFaturacao(query, v) {
  const r = {};
  const tem = (operacao) => new RegExp(`\\b${operacao}\\s*\\(`).test(query);

  if (tem("customerNextNumber")) r.customerNextNumber = { errors: [], data: String(clientes.length + 2) };
  if (tem("customerCreate")) {
    if (!v.data.number || !v.data.countryId || !v.data.languageId) r.customerCreate = erroDe("number", "is required");
    else {
      const cliente = { customerId: 100 + clientes.length, name: v.data.name, vat: v.data.vat, number: v.data.number };
      clientes.push(cliente);
      r.customerCreate = { errors: [], data: cliente };
    }
  }
  if (tem("documentSetsForDocument")) r.documentSetsForDocument = { errors: [], data: [{ documentSetId: 8, isDefault: false }, { documentSetId: 9, isDefault: true }] };
  if (tem("paymentMethods")) r.paymentMethods = { errors: [], data: METODOS };
  if (tem("invoices")) {
    const data = v.hoje
      ? faturas.map(comFalta).filter((f) => f.status === 1 && f.remainingReconciledValue > 0 && f.expirationDate < v.hoje)
      : faturas.filter((f) => f.ourReference?.includes(v.referencia));
    // Mais resultados parciais do que os que cabem numa página.
    if (v.referencia === "AMBIGUA") data.push(...Array.from({ length: 51 }, (_, i) => novaFatura(900 + i, { ourReference: `AMBIGUA-${i}` })));
    r.invoices = { errors: [], data: data.slice(0, 50), options: { pagination: { count: data.length } } };
  }
  if (tem("invoice")) r.invoice = { errors: [], data: comFalta(faturas.find((f) => f.documentId === v.documentId)) ?? null };
  if (tem("invoiceCreate")) {
    if (v.data.documentSetId !== 9) r.fatura = erroDe("documentSetId", "must be a valid document set");
    else if (!clientes.some((c) => c.customerId === v.data.customerId)) r.fatura = erroDe("customerId", "The customer provided does not exist for this company");
    else if (v.data.products.some((l) => !PRODUTOS.some((p) => p.productId === l.productId))) r.fatura = erroDe("products", "The product provided does not exist");
    else {
      const fatura = novaFatura(200 + faturas.length);
      faturas.push(fatura);
      r.fatura = gravarFatura(fatura, v.data);
    }
  }
  if (tem("invoiceUpdate")) {
    const fatura = faturas.find((f) => f.documentId === v.data.documentId);
    const resultado = fatura.status === 1 ? erroDe("status", "Closed documents can not be changed") : gravarFatura(fatura, v.data);
    r[/fatura:\s*invoiceUpdate/.test(query) ? "fatura" : "invoiceUpdate"] = resultado;
  }
  if (tem("receiptCreate")) {
    const [{ relatedDocumentId, value }] = v.data.relatedWith;
    if (v.data.totalValue !== value || v.data.payments[0].value !== value) r.receiptCreate = erroDe("totalValue", "must be equal to the related values");
    else {
      faturas.find((f) => f.documentId === relatedDocumentId).reconciledValue += value;
      ultimoRecibo += 1;
      r.receiptCreate = { errors: [], data: { documentId: ultimoRecibo, number: ultimoRecibo - 500, date: v.data.date, status: 1, totalValue: value } };
    }
  }
  if (tem("invoiceGetPDF")) r.invoiceGetPDF = true;
  if (tem("invoiceGetPDFToken")) {
    // O primeiro pedido chega antes de o PDF estar pronto.
    tentativasToken += 1;
    r.invoiceGetPDFToken = tentativasToken === 1 || modo === "pdf_nunca_pronto"
      ? erroDe("documentId", "The PDF is not ready")
      : { errors: [], data: { token: "token-simulado", path: "/privateassets/fatura.pdf", filename: "Fatura 2026-101.pdf" } };
  }
  return r;
}

let modo = "ok";
const emails = [];

function dados({ query, variables }) {
  if (/\bproduct\s*\(/.test(query)) {
    const produto = PRODUTOS.find((p) => p.productId === variables.productId);
    return {
      product: {
        errors: [],
        data: produto
          ? { ...produto, warehouses: [{ warehouseId: 507, stock: produto.stock, minStock: produto.minStock }] }
          : null,
      },
    };
  }
  if (/\bproducts\s*\(/.test(query)) {
    // Tal como no GraphQL, só devolve os campos pedidos.
    const data = /\bhasStock\b/.test(query)
      ? PRODUTOS
      : PRODUTOS.map(({ productId, name, reference }) => ({ productId, name, reference }));
    return { products: { errors: [], data } };
  }
  if (/\bcustomers\s*\(/.test(query)) {
    // Tal como no Moloni ON, a pesquisa aceita NIF parciais.
    const data = clientes.filter((c) => c.vat.includes(variables.nif));
    return { customers: { errors: [], data }, ...dadosFaturacao(query, variables) };
  }
  return dadosFaturacao(query, variables);
}

function responder(res, estado, corpo) {
  res.writeHead(estado, { "Content-Type": "application/json" });
  res.end(typeof corpo === "string" ? corpo : JSON.stringify(corpo));
}

http
  .createServer((req, res) => {
    let texto = "";
    req.on("data", (parte) => (texto += parte));
    req.on("end", () => {
      if (req.url === "/__emails") return responder(res, 200, emails);
      if (req.url === "/__repor") {
        repor();
        return responder(res, 200, {});
      }
      if (req.url.startsWith("/privateassets/")) {
        if (modo === "pdf_sem_ficheiro" || !req.url.endsWith("?jwt=token-simulado")) return responder(res, 403, {});
        res.writeHead(200, { "Content-Type": "application/octet-stream" });
        return res.end("%PDF-1.4 simulado");
      }
      if (req.url === "/__modo") {
        modo = JSON.parse(texto).modo;
        return responder(res, 200, { modo });
      }

      if (req.url === "/v3/smtp/email") {
        if (!req.headers["api-key"]) return responder(res, 401, { message: "Key not found" });
        emails.push(JSON.parse(texto));
        return responder(res, 201, { messageId: "<simulado>" });
      }

      if (modo === "sem_ligacao") return req.socket.destroy();
      if (modo === "http_401") return responder(res, 401, { message: "Unauthorized" });
      if (modo === "http_403") return responder(res, 403, { message: "Forbidden" });
      if (modo === "http_500") return responder(res, 500, { message: "Internal error" });
      if (modo === "json_invalido") return responder(res, 200, "<html>");
      if (modo === "graphql_autenticacao") {
        return responder(res, 200, { errors: [{ message: "You must be logged in" }] });
      }
      if (modo === "graphql_validacao") {
        return responder(res, 200, { data: { resultado: { errors: [{ field: "vat", msg: "validation failed" }], data: null } } });
      }
      if (modo === "graphql_operacao") {
        return responder(res, 200, { errors: [{ message: "Something went wrong" }] });
      }
      if (modo === "sem_dados") return responder(res, 200, {});
      if (modo === "graphql_malformado") return responder(res, 200, { errors: [null] });
      if (modo === "dados_inesperados") {
        const operacao = { errors: [], data: "inesperado" };
        return responder(res, 200, { data: { products: operacao, customers: operacao } });
      }

      if (req.headers.authorization !== `Bearer ${CHAVE_ESPERADA}`) {
        return responder(res, 401, { message: "Unauthorized" });
      }

      const pedido = JSON.parse(texto);
      if (pedido.variables?.companyId !== EMPRESA_ESPERADA) {
        return responder(res, 200, { errors: [{ message: "Variable $companyId of required type Int! was not provided" }] });
      }
      if (pedido.variables?.productId > INT_MAXIMO) {
        return responder(res, 200, { errors: [{ message: "Int cannot represent non 32-bit signed integer value" }] });
      }
      return responder(res, 200, { data: dados(pedido) });
    });
  })
  .listen(PORTA, () => console.log(`Moloni simulado na porta ${PORTA}`));
