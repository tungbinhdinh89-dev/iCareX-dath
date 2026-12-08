[CmdletBinding(SupportsShouldProcess = $true)]
param([string]$DataFile)
$ErrorActionPreference = 'Stop'
if ($DataFile) { $DataFile = (Resolve-Path -LiteralPath $DataFile).Path }
if ($PSCmdlet.ShouldProcess('Local icarex database configured by User Secrets/environment', 'Add demo users, vehicles, fuel/services, maintenance plans, inbox and sharing invitations')) {
    & (Join-Path $PSScriptRoot 'be.ps1') -Action seed-demo -DataFile $DataFile
}
