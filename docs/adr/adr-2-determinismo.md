---
type: adr
id: adr-2
status: accepted
date: 2026-12-04
---
# Simulação determinística e reprodutível

## Decisão

- Gerador próprio (xoshiro256**) com semente do cenário e um fluxo por finalidade (`populacao`, `voto:<proposição>`),
  em vez de `System.Random`, cuja implementação pode mudar entre versões do .NET.
- Toda iteração sobre dicionários e arquivos usa ordem explícita (ordinal).
- Nada vem de rede ou de LLM durante a rodada. Efeitos de leis e choques de notícias são arquivos versionados; um LLM
  pode rascunhá-los, mas o que entra é o arquivo revisado.
- Cada resultado leva o SHA-256 do cenário resolvido, da versão do motor e de todos os arquivos lidos.

## Consequências

Mesmo hash, mesmo resultado, em qualquer máquina. O teste `Mesma_entrada_da_o_mesmo_resultado_byte_a_byte` garante.
