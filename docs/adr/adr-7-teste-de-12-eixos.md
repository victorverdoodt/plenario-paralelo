---
type: adr
id: adr-7
status: accepted
date: 2026-12-04
---
# Teste de 12 eixos como régua comum de agentes, proposições e pessoas

## Contexto

Dois eixos (economia e costumes) não separam posições que pesam muito no Brasil, como segurança, ambiente, religião
e quem deve decidir. O site também precisava de atalhos do tipo "e se quem pensa como eu decidisse".

## Decisão

- **12 eixos**, de −1 a +1, com polos nomeados sem juízo de valor. A lista está em `src/Plenario.Core/Modelo/Eixos.cs`
  e em `web/src/sim/eixos.ts`, e as duas têm de bater:

  | Eixo | Polo −1 | Polo +1 |
  | --- | --- | --- |
  | economica | Estado | Mercado |
  | distribuicao | Igualdade | Mérito |
  | social | Progressista | Tradicional |
  | liberdades | Liberdades individuais | Ordem e autoridade |
  | seguranca | Prevenção e direitos | Punição |
  | ambiente | Preservação | Produção |
  | federacao | União | Estados e municípios |
  | mundo | Integração global | Soberania |
  | religiao | Laicidade | Valores religiosos |
  | mudanca | Reforma gradual | Ruptura |
  | decisao | Participação direta | Representação e especialistas |
  | orcamento | Gasto social | Equilíbrio fiscal |

- **Teste**: 60 afirmações próprias, 5 por eixo, com 2 ou 3 puxando para cada polo, para que concordar com tudo dê no
  máximo ±20 num eixo. A escala vai de −2 a +2, e "não sei" não conta. O score do eixo é Σ resposta × sinal ÷ (2 × respondidas);
  com menos de 3 respostas, o eixo fica indefinido. As afirmações aparecem numa ordem fixa, igual para todos.
- **Curto ou completo**: a pessoa escolhe antes de começar. O curto tem 36 afirmações, 3 por eixo (o mínimo para ter
  score), com pelo menos uma puxando para cada polo, para que concordar com tudo dê no máximo ±33 e caia no centro.
  O completo tem as 60 e erra menos. Quem fez o curto pode completar depois respondendo só as 24 que faltam
  (`CURTO`, `ORDEM_CURTO` e `ORDEM_RESTO` em `web/src/sim/eixos.ts`). Para votar, os dois valem igual: só a faixa
  de cada eixo vai ao servidor.
- **Agentes**: um contínuo `ideologia_<eixo>` por eixo no cenário. Para os 10 eixos novos, médias e ajustes por grupo
  são suposições pequenas, marcadas no `cenarios/base.yaml`. Os eixos são sorteados independentes entre si.
- **Proposições**: o prompt de catalogação pede a posição nos 12 eixos, às cegas (sem autor nem partido), com 0 onde
  o eixo não se aplica. As proposições antigas, com só `economica` e `social`, continuam válidas.
- **Afinidade do agente** com aprovar: Σ ideologia × posição ÷ max(1, √Σ posição²). Para proposições com um eixo, ou
  com posições pequenas, a conta é a mesma de antes. Com muitos eixos fortes, a norma impede que a ideologia engula o
  interesse próprio.
- **Como você**: no site, o voto de cada agente pesa exp(−d² ÷ 2·0,35²), em que d é a raiz da média dos quadrados das
  diferenças entre o agente e o resultado do teste, nos eixos definidos.
- **Privacidade**: as respostas e o resultado ficam só no navegador (localStorage). Nada vai para o servidor, nem com
  login (ADR-4).

## Consequências

- Os filtros "quem decide" do Monte a sua passam a ter os 12 eixos.
- Até a calibração com pesquisas de opinião, os 10 eixos novos dos agentes são hipótese, e os atalhos por eixo
  mostram o modelo, não o Brasil.
- Falta modelar a correlação entre eixos, por exemplo sorteando de um fator latente comum. A independência atual
  produz mais combinações "raras" do que existem.
