$root = $PSScriptRoot
$url = "http://127.0.0.1:8000"
$pidFile = Join-Path $root ".esports-server.pid"

try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri "$url/api/public" -TimeoutSec 2
    if ($response.StatusCode -eq 200) {
        Write-Host "ESPORTS SRLS e gia in esecuzione."
        Start-Process $url
        Start-Process "$url/admin"
        exit 0
    }
}
catch {
}

$securePassword = Read-Host "Password amministratore" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)

try {
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    if ($password.Length -lt 12) {
        throw "La password deve contenere almeno 12 caratteri."
    }
    $env:ESPORTS_ADMIN_PASSWORD = $password
    $process = Start-Process -FilePath "node.exe" -ArgumentList "server.js" -WorkingDirectory $root -WindowStyle Hidden -PassThru
    Set-Content -LiteralPath $pidFile -Value $process.Id -Encoding ASCII
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    Remove-Item Env:ESPORTS_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}

for ($attempt = 0; $attempt -lt 20; $attempt++) {
    Start-Sleep -Milliseconds 250
    try {
        $ready = Invoke-WebRequest -UseBasicParsing -Uri "$url/api/public" -TimeoutSec 2
        if ($ready.StatusCode -eq 200) {
            Write-Host "ESPORTS SRLS avviato su $url"
            Start-Process $url
            Start-Process "$url/admin"
            exit 0
        }
    }
    catch {
    }
}

throw "Il server non si e avviato entro 5 secondi."
