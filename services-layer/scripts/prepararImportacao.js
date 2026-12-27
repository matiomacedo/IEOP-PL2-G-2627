// Prepara os workflows para importação, com a empresa do Moloni ON e os e-mails dos avisos de cada ambiente.
// Uso: node --env-file=.env scripts/prepararImportacao.js
const fs = require("node:fs");
const path = require("node:path");

const { MOLONI_API_URL, MOLONI_MEDIA_URL, MOLONI_COMPANY_ID, ALERTA_EMAIL_REMETENTE, ALERTA_EMAIL_GESTOR } = process.env;

if (!/^[1-9]\d*$/.test(MOLONI_COMPANY_ID ?? "")) {
  console.error("MOLONI_COMPANY_ID tem de ser um número inteiro positivo.");
  process.exit(1);
}

for (const [nome, valor] of Object.entries({ ALERTA_EMAIL_REMETENTE, ALERTA_EMAIL_GESTOR })) {
  if (!/^[\w.%+-]+@[\w-]+(\.[\w-]+)+$/.test(valor ?? "")) {
    console.error(`${nome} tem de ser um endereço de e-mail válido.`);
    process.exit(1);
  }
}

const raiz = path.join(__dirname, "..");
const destino = path.join(raiz, ".importacao");
const origens = [
  ...fs
    .readdirSync(path.join(raiz, "workflows"))
    .filter((ficheiro) => ficheiro.endsWith(".json"))
    .map((ficheiro) => path.join(raiz, "workflows", ficheiro)),
  ...["workflow-alerta-stock-baixo.json", "workflow-pagamentos-em-atraso.json", "workflow-erros.json"].map((ficheiro) =>
    path.join(raiz, "..", "RPA", ficheiro),
  ),
];

fs.rmSync(destino, { recursive: true, force: true });
fs.mkdirSync(destino);

for (const origem of origens) {
  let conteudo = fs
    .readFileSync(origem, "utf8")
    .replaceAll("PREENCHER_MOLONI_COMPANY_ID", MOLONI_COMPANY_ID)
    .replaceAll("PREENCHER_EMAIL_REMETENTE", ALERTA_EMAIL_REMETENTE)
    .replaceAll("PREENCHER_EMAIL_GESTOR", ALERTA_EMAIL_GESTOR);
  if (MOLONI_API_URL) conteudo = conteudo.replaceAll("https://api.molonion.pt/v1", MOLONI_API_URL);
  // Apenas nos testes, para obter os PDF do simulador.
  if (MOLONI_MEDIA_URL) conteudo = conteudo.replaceAll("https://mediaapi.moloni.org", MOLONI_MEDIA_URL);
  fs.writeFileSync(path.join(destino, path.basename(origem)), conteudo);
}

console.log(`${origens.length} workflows preparados em ${destino}`);
