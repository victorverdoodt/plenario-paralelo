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
- **Ideologias, jeito de decidir e pensadores**: o resultado mostra as 3 ideologias mais perto, o método de decisão
  mais perto (ligado a uma aba ou a um atalho do Monte a sua) e os 3 pensadores e estadistas históricos mais perto
  (`IDEOLOGIAS`, `METODOS` e `FIGURAS` em `web/src/sim/ideologias.ts`). Cada item fixa só os eixos que o definem; a
  afinidade é 100 × (1 − d ÷ 1,5), no mínimo 0, com d a raiz da média dos quadrados das diferenças nesses eixos, e exige 2
  eixos em comum (com ÷ 2, quase tudo ficava entre 60% e 80%). Cada item mostra os eixos em que a pessoa fica perto (diferença
  até 0,4) e longe (0,9 ou mais), com o ícone do eixo, para explicar a porcentagem. Um item pode pesar um eixo mais que os
  outros (`pesos`): nos métodos, "Quem decide" pesa 3, porque é ele que separa votar cada lei de delegar; "Mudança"
  desempata vizinhos (representativa e consenso, tecnocracia e epistocracia) e "Federação" puxa o federativo. As listas são
  equilibradas entre os dois lados da economia, e cada ideologia tem um pensador com 70% ou mais, com teto parecido à
  esquerda e à direita (testes em `ideologias.test.ts`). O topo do resultado é um card com a ideologia mais perto, o
  método, o pensador mais parecido (com a ilustração, se houver) e o botão de compartilhar. A tela "Meu perfil" repete o
  pensador mais parecido e a ideologia mais perto: pelo resultado do teste no aparelho ou, sem ele, pelas faixas guardadas
  no servidor (cada faixa vira −0,67, 0 ou 0,67), com aviso de que a conta é aproximada. A conta roda no navegador. Pensadores são
  só pessoas já falecidas, cada uma com a obra ou o ato público que embasa a posição; políticos vivos ou em atividade
  ficam de fora, por neutralidade. A conta roda no navegador e nada vai ao servidor.
- **Ilustrações dos pensadores**: um pipe em `web/scripts/figuras/` e no workflow `figuras.yml`, que roda quando o
  pipe ou a lista de figuras (`ideologias.ts`) muda num ramo de trabalho. (1) `fontes.ts` acha a pessoa no Wikidata, conferindo nascimento e morte, e pega o
  retrato oficial no Commons, aceitando só domínio público, "No restrictions" (acervos públicos sem restrição de direitos), CC0, CC BY e CC BY-SA. (2) Uma IA de imagem redesenha o
  retrato em quatro cores chapadas da paleta, fora do repositório. Os links vão para `ilustracoes.json`. (3)
  `baixar.ts` e `vetorizar.ts` encaixam cada pixel na paleta e traçam as manchas em SVG (vtracer). O resultado vai para
  `web/public/figuras/` com `creditos.json`, e o site mostra o crédito do retrato junto da imagem. Ilustração de retrato
  CC BY-SA herda a mesma licença. Quem ainda não tem ilustração aparece só com o texto.
- **Compartilhar**: o resultado e o voto viram uma imagem gerada no navegador (`web/src/ui/compartilhar.ts`), enviada
  pelo compartilhamento do aparelho ou baixada. Só a pessoa decide compartilhar. Logo depois do voto, o cartão mostra
  "Voto registrado!" com Compartilhar, WhatsApp e Copiar link, sem a lista voltar ao topo; nas proposições que a Câmara
  já votou, quem votou antes vê "Você votou X. A Câmara aprovou/rejeitou" e pode compartilhar o mesmo card com o
  resultado. O link é `/p/<id>`: uma Pages Function (`web/functions/p/[id].ts`, HTML em `web/servidor/compartilhado.ts`)
  devolve título e descrição da proposição para a prévia no WhatsApp e nas redes e manda para `/?proposicao=<id>`, que
  abre a pauta destacando o cartão. O link é igual para todo mundo e não identifica quem votou nem como (ADR-4).

## Consequências

- Os filtros "quem decide" do Monte a sua passam a ter os 12 eixos.
- Até a calibração com pesquisas de opinião, os 10 eixos novos dos agentes são hipótese, e os atalhos por eixo
  mostram o modelo, não o Brasil.
- Falta modelar a correlação entre eixos, por exemplo sorteando de um fator latente comum. A independência atual
  produz mais combinações "raras" do que existem.
