---
type: adr
id: adr-9
status: accepted
date: 2026-12-04
---
# Perfil obrigatório para votar

## Contexto

Quem vota na plataforma se escolheu: não é uma amostra sorteada. Para corrigir o placar por região, idade, escolaridade e renda, e para montar as sociedades que pesam votos de formas diferentes (como a "como você"), cada voto precisa vir com o perfil de quem votou. Até aqui o teste de 12 eixos ficava só no navegador, e qualquer pessoa logada podia votar sem perfil.

Opinião política é dado pessoal sensível na LGPD (art. 5º, II, e art. 11). Ela só pode ser tratada com consentimento específico e destacado, para uma finalidade dita.

## Decisão

1. **Só vota quem tem o perfil mínimo**: aceite, dados demográficos e o teste de eixos (curto ou completo), na versão atual. Um passo a passo (`web/src/ui/perfil.ts`) leva a pessoa por: por quê → entrar → aceite → dados → eixos → enviar, uns 10 minutos com o teste curto. A trava fica na API (`POST /api/votar` responde 403 com `falta`), não só no botão.
   Os testes de matrizes e de conhecimento político são opcionais e vêm depois do voto liberado, como "subir de nível". A API os lista em `extras` enquanto faltam. Sem eles, o voto conta igual na Direta e entra nas sociedades ponderadas com o peso mínimo da regra (score 0). Decidido em dezembro de 2026 para reduzir o atrito: com os três testes, o primeiro voto levava de 20 a 25 minutos.
2. **O perfil guarda só faixas**:
   - UF;
   - faixa etária (4 faixas);
   - escolaridade (3);
   - renda domiciliar por pessoa em salários mínimos (5 faixas, mais "prefiro não dizer");
   - a faixa de cada eixo (3 por eixo);
   - a faixa do teste de matrizes e a do teste de conhecimento (inicial, intermediária ou avançada);
   - a área de atuação ou formação, numa lista fechada (`config/tecnocracia.yaml`), opcional para perfis antigos. Ela só
     serve à Tecnocracia por área: o voto vale mais quando a área bate com o tema oficial da Câmara da proposição.
     É autodeclarada, e é o primeiro atributo cortado na agregação (`0005_area`).

   As respostas, o score dos eixos e o número de acertos nas matrizes ficam no navegador.
3. **Consentimento explícito** numa caixa própria, com a finalidade escrita: ponderar e corrigir os votos. Sem a caixa marcada, a API recusa o perfil (`consentimento_em` registra quando).
4. **Ligado só ao id aleatório** do usuário, nunca ao e-mail (que já não é guardado, ADR-4).
5. **Nada sai sem agregação**: os mesmos 10 votos por célula do placar (ADR-4).
6. **Apagar a qualquer momento**: `POST /api/apagar` remove o perfil e os votos. Com `conta: true`, remove também a conta e as sessões.
7. **Ver o que está guardado**: `GET /api/meus-dados` devolve à própria pessoa o perfil em faixas, os votos com data e a conta (sem e-mail nem identidade), para o direito de acesso e a portabilidade (LGPD art. 18, II e V). O site mostra isso em Meu perfil, em qualquer aparelho, com download em JSON, e usa as faixas guardadas para atualizar o perfil num aparelho sem o resultado local do teste.
7. **Versão dos testes** (`VERSAO_TESTE` e `VERSAO_MATRIZES`): se os itens mudarem, a versão sobe, e quem tem perfil antigo refaz o teste.

## Consequências

- O placar corrigido por perfil (pós-estratificação contra o Censo e a PNAD) e a "como você" com votos reais ficam possíveis. Eles entram em passos seguintes.
- Há atrito para votar: login, cerca de 2 minutos de dados e de 5 a 8 minutos de teste de eixos. O rascunho dos dados fica no navegador para retomar depois.
- Quem não faz os testes opcionais pesa pouco nas ponderadas. Isso é intencional, mas faz a ponderada refletir mais quem fez os testes.
- O teste de matrizes tem 12 itens gerados por regras abertas (`web/src/sim/matrizes.ts`), com cortes de faixa provisórios (até 5, 6 a 9, 10 ou mais acertos) até haver dados para calibrar. Como as respostas ficam no navegador, dá para refazer até subir de faixa: a faixa serve para estudo, não como prova. O teste de conhecimento político (`web/src/sim/conhecimento.ts`) tem 12 perguntas factuais sobre as regras do jogo (Constituição, Congresso, orçamento, tributos), sem nomes, partidos nem conjuntura, cada uma com a fonte; o gabarito aparece no fim. Faixa em `web/migrations/0004_conhecimento.sql`.
- A faixa de raciocínio está em `web/migrations/0003_raciocinio.sql`. Perfis anteriores ficam sem ela e continuam votando, com o peso mínimo nas ponderadas até fazerem o teste. Atualizar os dados sem mandar os testes mantém as faixas já guardadas.
- O perfil chega por {{> endpoint plenario-api/perfil}}; sem ele completo, {{> endpoint plenario-api/votar}} responde 403 com a lista do que falta, {{> endpoint plenario-api/apagar}} remove tudo e {{> endpoint plenario-api/meus-dados}} mostra o que está guardado.
- A tabela `perfis` está em `web/migrations/0002_perfis.sql`. A rodada diária aplica a migração (o token da Cloudflare precisa da permissão D1 Edit).
