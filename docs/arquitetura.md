---
type: explanation
id: arquitetura
---
# Arquitetura

O Plenário Paralelo roda inteiro em serviços gratuitos (ADR-1): um job diário no GitHub Actions coleta os dados
públicos, cataloga com IA, roda o motor .NET e publica; o site estático e a API de participação ficam no
Cloudflare Pages, com os votos no D1. Os diagramas e tabelas abaixo são montados pelo VVPost a partir do catálogo
e do código, então acompanham as mudanças sem edição à mão.

## Contêineres

{{> diagram docs/diagramas/arquitetura.mmd}}

O diagrama é escrito à mão, mas cada bloco está ligado ao catálogo (`%% vvpost:bind`): o lint do VVPost acusa
conector novo que ele não mostra ou bloco ligado a algo que saiu.

## A rodada diária

O workflow `.github/workflows/diario.yml` roda às 06:00 de Brasília e, em ordem:

1. Coleta em paralelo votações, atos, notícias, pauta e proposições (`camara`, `senado`, notícias por RSS).
2. Cataloga com IA as notícias de ontem e as proposições em pauta (`gemini`, ou `anthropic`), às cegas (ADR-6).
3. Completa os temas oficiais da Câmara (`camara/temas`), usados pela Tecnocracia por área: o arquivo
   `config/tecnocracia.yaml` liga cada tema às áreas profissionais, e a proposição herda essas áreas. O passo é o comando `ingerir temas`, que grava `temas` no YAML da
   proposição; o cenário aponta o mapa na chave `tecnocracia` de `dados` (`cenarios/base.yaml`).

   {{> endpoint camara/temas}}

4. Lista o que o cidadão pode votar (`out/abertas.json`).
5. Exporta os votos da plataforma do D1, só agregados em grupos de 10 ou mais (ADR-4, `web/servidor/agregar.ts`).
6. Calibra o cenário contra as séries reais (`ibge-sidra`).
7. Grava os dados no repositório, roda os cenários e publica os resultados no R2 e o site no Pages.

## API de participação

As rotas vivem em `web/servidor/api.ts`, servidas pelas Pages Functions em `/api/*`. Toda escrita confere a
origem; a sessão é um cookie HttpOnly `__Host-sessao` de 30 dias, guardado no banco só como hash.

| Rota | Sessão | O que faz |
| --- | --- | --- |
| `GET /api/config` | não | Logins ligados, chave pública do Turnstile e mínimo do placar |
| `GET /api/eu` | opcional | Se está logado, os votos e o que falta no perfil |
| `GET /api/placar` | não | Votos por proposição, só com 10 ou mais (ADR-4) |
| `GET /api/entrar/google` | não | Vai para o login do Google |
| `GET /api/entrar/google/volta` | não | Volta do Google: cria a conta (só o HMAC do e-mail) e a sessão |
| `POST /api/entrar/email` | não | Pede o link de login, com Turnstile e limite de 3 por hora |
| `GET /api/entrar/email/volta` | não | Link de uso único (15 min): abre a sessão |
| `POST /api/sair` | sim | Encerra a sessão |
| `POST /api/perfil` | sim | Grava o perfil em faixas, com consentimento (ADR-9) |
| `POST /api/votar` | sim | Vota numa proposição aberta; exige perfil completo |
| `POST /api/apagar` | sim | Apaga perfil e votos (e a conta, com `conta: true`) |

As tabelas do D1: `usuarios`, `sessoes`, `links_email`, `votos` e `perfis`.

{{> connector plenario-api}}

{{> access}}

## Banco de dados (D1)

O banco `plenario-paralelo-votos` guarda contas (só o HMAC do e-mail), sessões, links de login, votos e perfis
(só faixas, com consentimento). As migrações ficam em `web/migrations/` (de `0001_inicial` a `0006_contas_por_ip`, o limite de contas novas
por IP da ADR-8, só com HMAC do IP) e a rodada diária as aplica.

{{> facts table}}

{{> facts migration}}

## Configuração e segredos

Os segredos ficam só no GitHub (Actions) e na Cloudflare (Pages), nunca no repositório.

{{> facts config}}

{{> variables}}

## Integrações externas

{{> integrations}}

## Mapa do código

{{> codemap src}}

{{> codemap web/src}}

{{> codemap web}}
