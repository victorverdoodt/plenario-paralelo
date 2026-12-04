---
type: adr
id: adr-3
status: accepted
date: 2026-12-04
---
# Parâmetros em arquivos de cenário com herança

## Decisão

Todo número que muda o resultado (pesos, distribuições, indicadores, fórmula do voto ponderado, viés de participação)
fica em `cenarios/*.yaml`, nunca no código. Cenários herdam com `extends`, e qualquer valor pode ser sobrescrito na
linha de comando com `--set`. O comando `plenario cenario` mostra o cenário final, já mesclado.

## Consequências

Testar uma hipótese nova é criar um arquivo de poucas linhas, sem recompilar. O código só muda quando o modelo muda.
