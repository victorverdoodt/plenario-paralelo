// Copia os resultados do exemplo (gerados pelo motor em ../out) para public/dados, para o site rodar sem a nuvem.
// Antes, na raiz do repositório:
//   dotnet run --project src/Plenario.Cli -- simular --cenario exemplos/cenario-exemplo.yaml
//   dotnet run --project src/Plenario.Cli -- abertas --cenario exemplos/cenario-exemplo.yaml --saida out/abertas-exemplo.json
//   dotnet run --project src/Plenario.Cli -- exportar-votacoes --cenario exemplos/cenario-exemplo.yaml --saida out/votacoes-exemplo
//   dotnet run --project src/Plenario.Cli -- exportar-parlamentares --cenario exemplos/cenario-exemplo.yaml --saida out/parlamentares-exemplo
import { copyFileSync, cpSync, existsSync, mkdirSync } from "node:fs";
const out = (f) => new URL("../../out/" + f, import.meta.url);
const pub = (f) => new URL("../public/dados/" + f, import.meta.url);
if (!existsSync(out("exemplo.json"))) {
  console.error("Rode antes os comandos do topo deste arquivo.");
  process.exit(1);
}
mkdirSync(pub(""), { recursive: true });
copyFileSync(out("exemplo.json"), pub("exemplo.json"));
if (existsSync(out("exemplo-sociedades.json"))) copyFileSync(out("exemplo-sociedades.json"), pub("exemplo-sociedades.json"));
if (existsSync(out("abertas-exemplo.json"))) copyFileSync(out("abertas-exemplo.json"), pub("abertas.json"));
if (existsSync(out("votacoes-exemplo"))) cpSync(out("votacoes-exemplo"), pub("votacoes"), { recursive: true });
if (existsSync(out("parlamentares-exemplo"))) cpSync(out("parlamentares-exemplo"), pub("parlamentares"), { recursive: true });
console.log("public/dados atualizado");
