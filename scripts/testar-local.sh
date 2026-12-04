#!/usr/bin/env bash
# Mesmo teste do testar-local.ps1, para Linux/macOS/WSL.
set -euo pipefail
cd "$(dirname "$0")/.."
cli="dotnet run --project src/Plenario.Cli --"
passo() { echo; echo "=== $1 ==="; shift; "$@"; }
passo "Testes automatizados" dotnet test
passo "Notícias (últimos 2 dias)" $cli ingerir noticias --dias 2
passo "Pauta do Plenário da Câmara" $cli ingerir pauta
passo "Proposições apresentadas" $cli ingerir proposicoes
de="$(date -d '7 days ago' +%F 2>/dev/null || date -v-7d +%F)"; ate="$(date +%F)"
passo "Votações da Câmara" $cli ingerir camara --de "$de" --ate "$ate"
passo "Votações do Senado" $cli ingerir senado --de "$de" --ate "$ate"
passo "Abertas para votar" $cli abertas
if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
  ontem="$(date -d yesterday +%F 2>/dev/null || date -v-1d +%F)"
  passo "IA: choques de ontem (só mostra)" $cli catalogar choques --dia "$ontem" --seco
  passo "IA: 3 proposições (só mostra)" $cli catalogar proposicoes --max 3 --seco
else
  echo "Sem ANTHROPIC_API_KEY: pulei a parte da IA."
fi
passo "Simulação do cenário base" $cli simular --cenario cenarios/base.yaml --saida out
echo "Tudo certo. Para ver o site: cd web && npm install && npm run dev"
