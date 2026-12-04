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

1. **Só vota quem tem perfil completo**: dados demográficos e o teste de eixos na versão atual. A trava fica na API (`POST /api/votar` responde 403 com `falta`), não só no botão.
2. **O perfil guarda só faixas**:
   - UF;
   - faixa etária (4 faixas);
   - escolaridade (3);
   - renda domiciliar por pessoa em salários mínimos (5 faixas, mais "prefiro não dizer");
   - a faixa de cada eixo (3 por eixo).

   As respostas e o score do teste ficam no navegador.
3. **Consentimento explícito** numa caixa própria, com a finalidade escrita: ponderar e corrigir os votos. Sem a caixa marcada, a API recusa o perfil (`consentimento_em` registra quando).
4. **Ligado só ao id aleatório** do usuário, nunca ao e-mail (que já não é guardado, ADR-4).
5. **Nada sai sem agregação**: os mesmos 10 votos por célula do placar (ADR-4).
6. **Apagar a qualquer momento**: `POST /api/apagar` remove o perfil e os votos. Com `conta: true`, remove também a conta e as sessões.
7. **Versão do teste** (`VERSAO_TESTE` na API): se as afirmações mudarem, a versão sobe, e quem tem perfil antigo refaz o teste.

## Consequências

- O placar corrigido por perfil (pós-estratificação contra o Censo e a PNAD) e a "como você" com votos reais ficam possíveis. Eles entram em passos seguintes.
- Há atrito para votar: login, cerca de 2 minutos de dados e cerca de 8 minutos de teste. O rascunho dos dados fica no navegador para retomar depois.
- O teste de conhecimento e raciocínio (`score_raciocinio` dos agentes) ainda não existe para pessoas reais e não é exigido agora.
- A tabela `perfis` está em `web/migrations/0002_perfis.sql`. A rodada diária aplica a migração (o token da Cloudflare precisa da permissão D1 Edit).
