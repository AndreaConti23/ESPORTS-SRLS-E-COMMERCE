$securePassword = Read-Host "Crea la password admin (almeno 12 caratteri)" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)

try {
    $env:ESPORTS_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    node (Join-Path $PSScriptRoot "server.js")
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    Remove-Item Env:ESPORTS_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
