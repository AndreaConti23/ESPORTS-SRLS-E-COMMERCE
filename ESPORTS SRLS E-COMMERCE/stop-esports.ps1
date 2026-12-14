$root = $PSScriptRoot
$pidFile = Join-Path $root ".esports-server.pid"

if (-not (Test-Path -LiteralPath $pidFile)) {
    Write-Host "Il server avviato da start-esports.ps1 non risulta attivo."
    exit 0
}

$processId = [int](Get-Content -LiteralPath $pidFile -Raw)
if (Get-Process -Id $processId -ErrorAction SilentlyContinue) {
    Stop-Process -Id $processId -Force
    Write-Host "ESPORTS SRLS fermato."
}
else {
    Write-Host "Il processo del server non e piu attivo."
}

Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
