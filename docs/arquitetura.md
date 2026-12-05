# Arquitetura

Visão do sistema inteiro: de onde vêm os dados, como a simulação roda todo dia, como o site é publicado e como a
participação dos cidadãos chega ao banco. As decisões por trás de cada escolha estão nas ADRs (custo zero na ADR-1,
determinismo na ADR-2, privacidade na ADR-4, contas falsas na ADR-8, perfil para votar na ADR-9).

## Contêineres

{{> diagram docs/diagramas/arquitetura.mmd}}

| Peça | Onde está | O que faz |
| --- | --- | --- |
| Motor de simulação | `src/Plenario.Core` (.NET 8) | Agentes, sociedades, efeitos das leis, choques e exógenas, calibração. Determinístico: mesma entrada, mesmo hash (ADR-2). |
| Coleta | `src/Plenario.Ingest` | Clientes das fontes oficiais, com timeout, nova tentativa e respeito ao 429. |
| Linha de comando | `src/Plenario.Cli` | Os comandos que o Action e quem contribui rodam (abaixo). |
| Site | `web/src` (Vite, TypeScript, Three.js) | Mapa 3D (`cena/`), simulação no navegador para o "Monte a sua" (`sim/`) e telas (`ui/`). |
| API de participação | `web/functions/api/[[rota]].ts` → `web/servidor/api.ts` | Pages Functions com o D1. Referência completa abaixo. |
| Banco | D1 `plenario-paralelo-votos`, migrações em `web/migrations/` | Só o necessário para votar, sem e-mail nem nome (ADR-4). |
| Rotina diária | `.github/workflows/diario.yml` | Coleta, catalogação, calibração, simulação, gravação dos dados e publicação. |

## Ciclo diário

O workflow `diario.yml` roda às 06:00 de Brasília (09:00 UTC) e também à mão. Um grupo de concorrência garante uma
rodada por vez.

1. **Coleta em paralelo e incremental.** Votações da Câmara e do Senado, MPs e decretos (base de legislação do
   Senado), notícias, pauta, proposições, séries reais e população por município. Uma fonte fora do ar vira aviso e
   não derruba a rodada. Votações já gravadas não são baixadas de novo.
2. **Catalogação por IA** (ADR-6), quando há chave do Gemini ou da Anthropic: choques das notícias de ontem e
   proposições em pauta. As respostas passam pela mesma validação, e a cota grátis do dia é respeitada.
3. **Abertas:** o que o cidadão pode votar agora (`out/abertas.json`).
4. **Votos da plataforma:** exporta do D1 só os agregados, em grupos de 10 ou mais, para o simulador.
5. **Calibração** contra o Brasil real (`data/calibracao/base.yaml`).
6. **Grava os dados no repositório:** commit do bot e push com `pull --rebase` (até 4 tentativas).
7. **Cenários:** roda `cenarios/*.yaml`, com o futuro projetado a partir de hoje.
8. **Publicação:** monta o site com os resultados em `resultados/` e publica no Cloudflare Pages
   (`wrangler pages deploy`), com as Functions da API.

## Comandos da linha de comando

| Comando | Para quê |
| --- | --- |
| `ingerir camara\|senado\|mpv\|decretos\|pauta\|proposicoes\|noticias\|series\|ibge\|municipios` | Coleta de cada fonte para `data/` |
| `catalogar choques\|proposicoes` | Catalogação por IA (também em modo manual, `--ia manual`) |
| `abertas` | Proposições em votação para o cidadão |
| `calibrar --cenario` | Ajusta tendência, reversão e escala contra as séries reais |
| `simular --cenario` | Roda um cenário e grava `out/<cenario>.json` |
| `exportar-votacoes`, `exportar-series` | Arquivos que o site lê |
| `candidatas`, `alinhamento` | Ajuda para quem contribui com modelos de lei |

## Dados no repositório

| Pasta | Conteúdo |
| --- | --- |
| `data/votacoes`, `data/atos`, `data/pauta`, `data/proposicoes-camara` | Congresso e Executivo, por mês |
| `data/noticias` | Notícias do dia (título, resumo, link) |
| `data/series` | Séries reais (BCB, IBGE, Sinesp, Ipea, commodities) |
| `data/choques/auto`, `data/proposicoes/auto`, `data/ia` | Catalogação por IA com trilha de auditoria |
| `data/calibracao` | Parâmetros calibrados por cenário |
| `data/votos-cidadaos` | Votos da plataforma, só agregados |
| `data/ibge` | População por UF e por município |

As licenças de cada conjunto de dados estão em `DADOS-LICENCAS.md`.

## API de participação

Todas as rotas ficam sob `/api`. POST só com `Content-Type: application/json` e `Origin` do próprio site. A sessão vai
no cookie `__Host-sessao`, e a resposta de erro é sempre `{"erro": "..."}`.

{{> connector api-participacao}}

## Banco de dados (D1)

| Tabela | Campos principais | Observação |
| --- | --- | --- |
| `usuarios` | `id` aleatório, `identidade`, `metodo`, `criado_em` | `identidade` = HMAC-SHA256(`SEGREDO_HASH`, e-mail). O e-mail não é guardado. |
| `sessoes` | `token_hash`, `usuario_id`, `expira_em` | Guarda o SHA-256 do cookie, nunca o cookie. 30 dias. |
| `links_email` | `token_hash`, `identidade`, `expira_em`, `usado` | Link de uso único, 15 minutos, no máximo 3 por hora. |
| `votos` | `usuario_id`, `proposicao`, `voto`, `atualizado_em` | Um voto por pessoa por proposição (chave composta). |
| `perfis` | `uf`, `faixa_etaria`, `escolaridade`, `renda`, `eixos`, versões e faixas dos testes | Só faixas, com o consentimento registrado (ADR-9). |

Migrações: `0001_inicial`, `0002_perfis`, `0003_raciocinio`, `0004_conhecimento`. O Action aplica as pendentes com
`wrangler d1 migrations apply`.

## Configuração e segredos

| Nome | Onde | Para quê |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Segredos do GitHub | Publicar no Pages e mexer no D1 pelo Action |
| `GEMINI_API_KEY` ou `ANTHROPIC_API_KEY` | Segredos do GitHub | Catalogação por IA (provedor em `config/ia.yaml`) |
| `TURNSTILE_SITE_KEY` | `web/wrangler.toml` (`[vars]`) | Chave pública do Turnstile |
| `TURNSTILE_SECRET`, `SEGREDO_HASH`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Segredos do projeto Pages | Login e anti-robô |
| `EMAIL_API_TOKEN`, `EMAIL_FROM`, `CF_ACCOUNT_ID` | Segredos do projeto Pages | Login por link no e-mail (hoje desligado) |
| `DB` | `web/wrangler.toml` (`[[d1_databases]]`) | Ligação com o D1 `plenario-paralelo-votos` |
