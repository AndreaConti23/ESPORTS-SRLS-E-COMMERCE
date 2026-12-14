$root = $PSScriptRoot
$credentialFile = Join-Path $root ".esports-admin-credential.xml"
$launcherFile = Join-Path $root "start-esports-auto.ps1"
$taskName = "ESPORTS SRLS Local Server"

$securePassword = Read-Host "Password amministratore (almeno 12 caratteri)" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)

try {
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    if ($password.Length -lt 12) {
        throw "La password deve contenere almeno 12 caratteri."
    }
    $securePassword | Export-Clixml -LiteralPath $credentialFile

    $action = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$launcherFile`""
    & schtasks.exe /Create /TN $taskName /TR $action /SC ONLOGON /RL LIMITED /F | Out-Host
    if ($LASTEXITCODE -ne 0) {
        throw "Impossibile creare l'attivita automatica di Windows."
    }

    Write-Host "Avvio automatico configurato."
    Write-Host "Il server verra avviato dopo ogni accesso a Windows."
    Write-Host "Nel frattempo il sito sara disponibile soltanto sul tuo computer."
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    $password = ""
}
