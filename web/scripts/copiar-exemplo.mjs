// Copia o resultado do cenário de exemplo (gerado pelo motor em ../out) para public/dados, para o site rodar sem a nuvem.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
const origem = new URL("../../out/exemplo.json", import.meta.url);
if (!existsSync(origem)) {
  console.error("Rode antes: dotnet run --project src/Plenario.Cli -- simular --cenario exemplos/cenario-exemplo.yaml");
  process.exit(1);
}
mkdirSync(new URL("../public/dados/", import.meta.url), { recursive: true });
copyFileSync(origem, new URL("../public/dados/exemplo.json", import.meta.url));
console.log("public/dados/exemplo.json atualizado");
