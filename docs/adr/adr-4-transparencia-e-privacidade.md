---
type: adr
id: adr-4
status: accepted
date: 2026-12-04
---
# Tudo público e auditável, exceto dados de pessoas

## Contexto

O repositório é público, porque pesos e medidas precisam ser auditáveis. Opinião política é dado pessoal sensível
pela LGPD (art. 5º, II), e o score dos testes também identifica.

## Decisão

**Público no repositório:** código, cenários, pesos, fórmula do score, efeitos de cada proposição com a fonte,
choques, votações do Congresso (já públicas) e o hash de cada rodada.

**Nunca no repositório nem no JSON publicado:** e-mail, identificador de conta, respostas dos testes e voto
individual. Ficam só no D1, com acesso restrito à API.

**Votos que entram na simulação** (`data/votos-cidadaos/<proposição>.json`) são exportados já agregados: cada linha
é um grupo com o mesmo voto, região, quintil de renda e faixa de score (centro da faixa, de 0,1 em 0,1), com a
quantidade de pessoas. Grupos com menos de k = 10 pessoas são juntados ao grupo vizinho (faixa de score mais
próxima, depois a mesma região) antes da exportação, até todos terem pelo menos k.

**Consentimento:** a pessoa aceita, de forma explícita e separada, o uso do voto e do score na pesquisa, e pode
apagar a conta e os dados a qualquer momento. Segredos (OAuth, Cloudflare) ficam nos secrets do GitHub e da Cloudflare.

## Consequências

A simulação perde a granularidade individual, que ela não precisa. Qualquer pessoa pode refazer o resultado com os
dados agregados.
