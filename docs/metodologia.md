# Metodologia

## O ciclo diário

1. O job diário ingere as votações novas do Plenário da Câmara e do Senado (`plenario ingerir camara|senado`).
2. Proposições votadas que ainda não têm modelo aparecem em `plenario candidatas`. Cada uma ganha um arquivo em
   `data/proposicoes/` com a posição ideológica e os efeitos esperados, revisado por uma pessoa num pull request.
3. Notícias relevantes viram choques em `data/choques/`, também revisados num pull request.
4. O motor roda cada cenário de `cenarios/` e publica um JSON por cenário com o hash da entrada.

Nada que muda o resultado entra sem passar pelo Git, então todo resultado publicado pode ser refeito.

## Cenário

Um cenário (`cenarios/*.yaml`) define a população, os indicadores, o bem-estar, as sociedades e o eleitorado.
Para testar outra hipótese, crie um arquivo com `extends: base.yaml` e mude só o necessário, ou rode com
`--set caminho=valor`. Listas com `id` (sociedades, indicadores) são mescladas pelo id, e `remover: true` tira um item.

```bash
dotnet run --project src/Plenario.Cli -- simular --cenario cenarios/base.yaml \
  --set sociedades.ponderada.peso.termos.score_raciocinio=2
```

## População

Os agentes são distribuídos pelas UFs na proporção exata do Censo 2022 (SIDRA 4709). Cada agente carrega o peso
populacional da sua UF. Renda, escolaridade, faixa etária, ideologia e scores são sorteados das distribuições do
cenário, que podem variar por região e ter a média deslocada por categoria.

## Indicadores e efeitos

Cada indicador tem valor inicial, limites, uma tendência e uma taxa de reversão diária à tendência. Uma lei aprovada
agenda efeitos: quanto muda, em quanto tempo começa (`defasagem_dias`), por quanto tempo se distribui
(`duracao_dias`) e se a mudança é estrutural (`persistente`, que desloca a tendência) ou passageira.

## Bem-estar

O bem-estar de um agente é a soma, em cada indicador, de peso × sentido × variação relativa ao valor inicial.
Os pesos podem mudar por grupo (a inflação pesa mais para o quintil mais pobre). Zero é "igual ao começo".

## Eleitorado

Enquanto a plataforma não tem votos, os agentes votam por conta própria: misturam a afinidade ideológica com a
proposição e o efeito esperado no próprio bem-estar, mais um ruído. A participação pode ter viés por grupo, para
imitar quem de fato vota em plataformas online. Quando há votos reais para a proposição, eles substituem os
sintéticos (`eleitorado.fonte: misto`).

## Limites que precisam estar claros

- Os efeitos de cada lei são estimativas. Eles são públicos, têm fonte e podem ser contestados num pull request,
  mas continuam sendo hipóteses.
- Quem vota na plataforma não representa o Brasil. A sociedade "direta corrigida" existe para mostrar o tamanho
  desse viés.
- O peso por score é, na prática, uma epistocracia. O projeto o trata como objeto de estudo, não como proposta.
  Um teste de matrizes online não é um teste de QI validado; o score se chama "raciocínio" por isso.
