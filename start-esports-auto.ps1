$root = $PSScriptRoot
$credentialFile = Join-Path $root ".esports-admin-credential.xml"
$pidFile = Join-Path $root ".esports-server.pid"
$logFile = Join-Path $root "esports-server.log"
$url = "http://127.0.0.1:8000"

try {
    Invoke-WebRequest -UseBasicParsing -Uri "$url/api/public" -TimeoutSec 2 -ErrorAction Stop | Out-Null
    exit 0
}
catch {
}

if (-not (Test-Path -LiteralPath $credentialFile)) {
    Write-Error "Credenziali locali ESPORTS SRLS non configurate. Esegui setup-auto-start.ps1."
    exit 1
}

$securePassword = Import-Clixml -LiteralPath $credentialFile
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)

try {
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $env:ESPORTS_ADMIN_PASSWORD = $password
    $process = Start-Process -FilePath "node.exe" -ArgumentList "server.js" -WorkingDirectory $root `
        -WindowStyle Hidden -RedirectStandardOutput $logFile -RedirectStandardError $logFile -PassThru
    Set-Content -LiteralPath $pidFile -Value $process.Id -Encoding ASCII
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    Remove-Item Env:ESPORTS_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}

for ($attempt = 0; $attempt -lt 20; $attempt++) {
    Start-Sleep -Milliseconds 250
    try {
        Invoke-WebRequest -UseBasicParsing -Uri "$url/api/public" -TimeoutSec 2 -ErrorAction Stop | Out-Null
        Start-Process $url
        exit 0
    }
    catch {
    }
}

exit 1
