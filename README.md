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
| `docs/` | Documentação no [VVPost](https://github.com/victorverdoodt/vvpost-community): metodologia, ADRs, requisitos e propostas. |

## Como contribuir com um modelo de lei

1. Rode `plenario candidatas` para ver as proposições votadas sem modelo.
2. Crie `data/proposicoes/<SIGLA>-<NUMERO>-<ANO>.yaml` com `votacoes`, `posicao`, `efeitos` e `fonte`
   (veja `exemplos/dados/proposicoes/`).
3. Abra um pull request explicando de onde vieram os números.

## Privacidade

Nenhum dado individual entra neste repositório. Veja [ADR 4](docs/adr/adr-4-transparencia-e-privacidade.md).

## Licença

MIT.
