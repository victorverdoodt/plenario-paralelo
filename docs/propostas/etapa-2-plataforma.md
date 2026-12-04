---
type: proposal
id: prop-plataforma
status: proposed
affects: table:usuarios, table:respostas_teste, table:votos, config:GOOGLE_CLIENT_ID
requirements: req-privacidade
---
# Plataforma: login, testes e votação

## Por quê

Para as sociedades direta e ponderada usarem votos de pessoas reais em vez do eleitorado sintético.

## O que muda

- Worker em TypeScript com D1: login com Google, consentimento, teste de perfil político, teste de matrizes,
  teste de conhecimento político e voto nas proposições em pauta.
- Exportação diária dos votos agregados (k ≥ 10) para `data/votos-cidadaos/`.
- Front em Vite + React no Cloudflare Pages.

## Fora do escopo

Visualização do mundo (etapa 4) e notícias automáticas.

## Como verificar

Testes da exportação provando que nenhum grupo exportado tem menos de 10 pessoas nem identificador.
