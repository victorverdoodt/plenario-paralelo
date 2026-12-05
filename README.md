# Plenário Paralelo

Simulação de pesquisa que compara o Brasil governado pelo Congresso real com o Brasil que teria saído das mesmas
votações decididas pelos cidadãos, com voto igual ou com voto ponderado pelo score de testes.

Todas as sociedades começam iguais e recebem os mesmos choques externos; a única diferença é quem decide cada
proposição. Tudo o que muda o resultado (pesos, efeitos das leis, fórmula do score) é público e versionado aqui,
e cada resultado traz o hash da entrada para qualquer pessoa refazer a conta.

> Estado: etapa 1 (motor e dados). Os valores do cenário base ainda são aproximações a calibrar, e os dados em
> `exemplos/` são fictícios.

## Rodar

Precisa do .NET 8.

```bash
dotnet test
dotnet run --project src/Plenario.Cli -- simular --cenario exemplos/cenario-exemplo.yaml
dotnet run --project src/Plenario.Cli -- simular --cenario cenarios/base.yaml --set eleitorado.participacao=0.5
dotnet run --project src/Plenario.Cli -- ingerir camara --de 2025-02-01 --ate 2025-02-28
dotnet run --project src/Plenario.Cli -- candidatas
```

## Site

O site em `web/` desenha um Brasil em miniatura com Three.js: pessoas, prédios, veículos, florestas e queimadas
reagem aos indicadores da sociedade escolhida, e a linha do tempo mostra cada lei, ato e notícia com as fontes.

```bash
dotnet run --project src/Plenario.Cli -- simular --cenario exemplos/cenario-exemplo.yaml
cd web && npm install && npm run exemplo && npm run dev
```

Para ver um resultado publicado: `?dados=<url do JSON>`. Para chegar perto de uma cidade: `?foco=RJ`.

![O Brasil em miniatura](docs/assets/site-brasil.png)
![De perto: Rio de Janeiro com prédios, veículos e pessoas](docs/assets/site-cidade.png)

## Estrutura

| Pasta | O que tem |
| --- | --- |
| `cenarios/` | Cenários: população, indicadores, bem-estar, sociedades e eleitorado. Herdam com `extends`. |
| `data/ibge/` | População por UF do Censo 2022. |
| `data/votacoes/` | Votações do Plenário da Câmara e do Senado, normalizadas, gravadas pelo job diário. |
| `data/proposicoes/` | Uma proposição por arquivo: posição ideológica e efeitos esperados, com a fonte. |
| `data/choques/` | Choques externos (notícias) que atingem todas as sociedades. |
| `data/votos-cidadaos/` | Votos da plataforma, só agregados em grupos de 10 ou mais pessoas. |
| `src/Plenario.Core` | Motor determinístico. |
| `src/Plenario.Ingest` | Clientes das APIs da Câmara, do Senado e do IBGE. |
| `src/Plenario.Cli` | Linha de comando. |
| `web/` | Site da simulação (Vite, TypeScript, Three.js). |
| `docs/` | Documentação no [VVPost](https://github.com/victorverdoodt/vvpost-community): metodologia, ADRs, requisitos e propostas. |

## Como contribuir com um modelo de lei

1. Rode `plenario candidatas` para ver as proposições votadas sem modelo.
2. Crie `data/proposicoes/<SIGLA>-<NUMERO>-<ANO>.yaml` com `votacoes`, `posicao`, `efeitos` e `fonte`
   (veja `exemplos/dados/proposicoes/`).
3. Abra um pull request explicando de onde vieram os números.

## Privacidade

Nenhum dado individual entra neste repositório. Veja [ADR 4](docs/adr/adr-4-transparencia-e-privacidade.md).

## Licença

O código (C#, TypeScript, scripts e workflows) é MIT: veja [LICENSE](LICENSE).

Os dados de terceiros que o repositório guarda ou publica seguem a licença de cada fonte:

| Dados | Fonte | Licença |
|---|---|---|
| Prédios e ruas das cidades (`web/public/predios/`) | Overture Maps Foundation, release 2026-11-18.0 | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), inclui © colaboradores do OpenStreetMap; derivados seguem a ODbL |
| Cobertura do solo (`web/src/dados/hexes.json`) | ESA WorldCover 2021 | CC BY 4.0 |
| Altitude (`web/src/dados/hexes.json`) | Copernicus DEM GLO-90 | © DLR e Airbus, fornecido pela ESA |
| Contornos, rios e rodovias | Natural Earth 1:10m | Domínio público |
| Votações, proposições, séries e população | Câmara, Senado, Planalto, IBGE, Banco Central, Tesouro e outras fontes públicas citadas em `data/fontes/` | Dados públicos, com a fonte citada |

Os resultados da simulação (`out/`, JSON publicado pelo site) podem ser reusados com crédito ao Plenário Paralelo.
