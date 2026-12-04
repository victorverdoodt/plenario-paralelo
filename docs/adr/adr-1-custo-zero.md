---
type: adr
id: adr-1
status: accepted
date: 2026-12-04
---
# Arquitetura de custo quase zero na Cloudflare e no GitHub

## Contexto

O projeto é pessoal, sem financiamento, e precisa aguentar picos de acesso.

## Decisão

- **Motor (C#/.NET)** roda uma vez por dia num job agendado do GitHub Actions e publica o resultado como JSON
  estático no Cloudflare R2.
- **API (TypeScript)** em Cloudflare Workers com banco D1: login com Google (OAuth direto no Worker, sessão no D1),
  testes e votos.
- **Front (Vite + React)** no Cloudflare Pages. Lê o JSON pronto e chama a API.

Workers não rodam .NET, e os Containers da Cloudflare exigem o plano pago; por isso a API é em TypeScript e o motor,
a parte complexa, fica em C# fora da Cloudflare.

## Consequências

O site escala sem servidor ligado. O resultado da simulação muda uma vez por dia, não em tempo real.
