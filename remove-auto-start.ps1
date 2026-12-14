$taskName = "ESPORTS SRLS Local Server"
& schtasks.exe /Delete /TN $taskName /F
$credentialFile = Join-Path $PSScriptRoot ".esports-admin-credential.xml"
if (Test-Path -LiteralPath $credentialFile) {
    Remove-Item -LiteralPath $credentialFile -Force
}
