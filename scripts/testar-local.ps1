# Teste de ponta a ponta na sua máquina (Windows / PowerShell).
# Uso:  powershell -ExecutionPolicy Bypass -File scripts/testar-local.ps1        (sem IA)
#       $env:ANTHROPIC_API_KEY="..." ; powershell -ExecutionPolicy Bypass -File scripts/testar-local.ps1   (com IA, sem gravar nada)
# Um passo que falha não para os outros; no fim, a lista do que falhou.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
$cli = "dotnet run --project src/Plenario.Cli --"

$falhas = @()
function Passo($titulo, $comando) {
    Write-Host "`n=== $titulo ===" -ForegroundColor Cyan
    Invoke-Expression $comando
    if ($LASTEXITCODE -ne 0) { $script:falhas += $titulo; Write-Host "FALHOU: $titulo" -ForegroundColor Red }
}

Passo "Testes automatizados" "dotnet test"
Passo "Notícias (últimos 2 dias)" "$cli ingerir noticias --dias 2"
Passo "Séries reais (Selic, dólar, Ibovespa, endividamento...)" "$cli ingerir series"
Passo "Pauta do Plenário da Câmara" "$cli ingerir pauta"
Passo "Proposições apresentadas (últimos 2 dias)" "$cli ingerir proposicoes"
$de = (Get-Date).AddDays(-7).ToString("yyyy-MM-dd"); $ate = (Get-Date).ToString("yyyy-MM-dd")
Passo "Votações da Câmara (7 dias)" "$cli ingerir camara --de $de --ate $ate"
Passo "Votações do Senado (7 dias)" "$cli ingerir senado --de $de --ate $ate"
Passo "O que o cidadão pode votar agora" "$cli abertas"

if ($env:ANTHROPIC_API_KEY) {
    $ontem = (Get-Date).AddDays(-1).ToString("yyyy-MM-dd")
    Passo "IA: choques das notícias de ontem (só mostra)" "$cli catalogar choques --dia $ontem --seco"
    Passo "IA: 3 proposições em pauta (só mostra)" "$cli catalogar proposicoes --max 3 --seco"
} else {
    Write-Host "`nSem ANTHROPIC_API_KEY: pulei a parte da IA." -ForegroundColor Yellow
}

Passo "Simulação do cenário base" "$cli simular --cenario cenarios/base.yaml --saida out"
Passo "Exporta para o site" "$cli abertas --saida web/public/dados/abertas.json; $cli exportar-votacoes --saida web/public/dados/votacoes; $cli exportar-series --saida web/public/dados/series.json"
if ($falhas.Count -gt 0) { Write-Host "`nFalharam: $($falhas -join ', ')" -ForegroundColor Red; exit 1 }
Copy-Item out/base.json web/public/dados/base.json -ErrorAction SilentlyContinue
Write-Host "`nTudo certo. Para ver o site com os dados reais: cd web; npm install; npm run dev  e abra http://localhost:5173/?dados=dados/base.json  (Node 20.19+ ou 22)" -ForegroundColor Green
