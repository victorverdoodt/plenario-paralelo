# Teste de ponta a ponta na sua máquina (Windows / PowerShell).
# Uso:  pwsh scripts/testar-local.ps1        (sem IA)
#       $env:ANTHROPIC_API_KEY="..." ; pwsh scripts/testar-local.ps1   (com IA, sem gravar nada)
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
$cli = "dotnet run --project src/Plenario.Cli --"

function Passo($titulo, $comando) {
    Write-Host "`n=== $titulo ===" -ForegroundColor Cyan
    Invoke-Expression $comando
    if ($LASTEXITCODE -ne 0) { throw "falhou: $titulo" }
}

Passo "Testes automatizados" "dotnet test"
Passo "Notícias (últimos 2 dias)" "$cli ingerir noticias --dias 2"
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
Write-Host "`nTudo certo. Para ver o site: cd web; npm install; npm run dev" -ForegroundColor Green
