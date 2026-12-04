---
type: adr
id: adr-5
status: proposed
date: 2026-12-04
---
# Como o score dos testes vira peso de voto

## Decisão proposta

`peso = clamp(base + Σ coeficiente × score, min, max)`, com scores de 0 a 1 e os coeficientes no cenário.
No cenário base: `base 0.5`, `score_raciocinio 1.0`, `score_conhecimento_politico 0.5`, entre 0.25 e 3.
O cenário `epistocracia-forte` testa pesos bem maiores.

## Em aberto

- Quais testes entram: perfil político (eixos econômico e social, que não dão peso, só posição), raciocínio com
  matrizes (itens próprios, abertos e com dificuldade calibrada) e conhecimento político (perguntas factuais sobre
  instituições).
- Como evitar decorar respostas: banco de itens maior que o teste, sorteado por pessoa.
- Se o peso deve considerar também o perfil (por exemplo, diversidade ideológica), o que mudaria a natureza da sociedade.
