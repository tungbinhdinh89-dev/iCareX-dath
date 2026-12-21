[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [switch]$EnableWorker,
    [switch]$DisableWorker,
    [switch]$GenerateVapid,
    [ValidateRange(15, 3600)]
    [int]$PollSeconds = 60,
    [string]$Subject = ''
)
$ErrorActionPreference = 'Stop'
$repositoryRoot = Split-Path $PSScriptRoot -Parent
$projectPath = Join-Path $repositoryRoot 'src/iCareX.Web/iCareX.Web.Api/iCareX.Web.Api.csproj'

if ($EnableWorker -and $DisableWorker) {
    throw 'Cannot specify both -EnableWorker and -DisableWorker.'
}

$secrets = @{}
if ($EnableWorker) {
    $secrets['MaintenanceDelivery:Enabled'] = 'true'
    $secrets['MaintenanceDelivery:PollSeconds'] = [string]$PollSeconds
} elseif ($DisableWorker) {
    $secrets['MaintenanceDelivery:Enabled'] = 'false'
}

if ($GenerateVapid) {
    if ([string]::IsNullOrWhiteSpace($Subject)) {
        $Subject = (Read-Host 'VAPID Subject (e.g. mailto:admin@example.com)').Trim()
    }
    if (-not $Subject.StartsWith('mailto:', [System.StringComparison]::OrdinalIgnoreCase)) {
        throw 'VAPID Subject must start with mailto:'
    }
    $apiDll = Join-Path $repositoryRoot 'src/iCareX.Web/iCareX.Web.Api/bin/Debug/net10.0/WebPush.dll'
    if (-not (Test-Path -LiteralPath $apiDll)) {
        $apiDll = Join-Path $repositoryRoot 'src/iCareX.Web/iCareX.Web.Api/bin/Release/net10.0/WebPush.dll'
    }
    if (-not (Test-Path -LiteralPath $apiDll)) {
        Write-Host 'Building API once to locate WebPush assembly...' -ForegroundColor Cyan
        dotnet build $projectPath --verbosity quiet | Out-Null
        $apiDll = Join-Path $repositoryRoot 'src/iCareX.Web/iCareX.Web.Api/bin/Debug/net10.0/WebPush.dll'
    }
    Add-Type -Path $apiDll
    $vapid = [WebPush.VapidHelper]::GenerateVapidKeys()
    $secrets['MaintenanceDelivery:PublicKey'] = $vapid.PublicKey
    $secrets['MaintenanceDelivery:PrivateKey'] = $vapid.PrivateKey
    $secrets['MaintenanceDelivery:Subject'] = $Subject
}

if ($secrets.Count -eq 0) {
    Write-Host 'Usage:' -ForegroundColor Cyan
    Write-Host '  .\scripts\configure-delivery.ps1 -EnableWorker -PollSeconds 60'
    Write-Host '  .\scripts\configure-delivery.ps1 -DisableWorker'
    Write-Host '  .\scripts\configure-delivery.ps1 -GenerateVapid -Subject mailto:you@example.com -EnableWorker'
    return
}

$summaryKeys = ($secrets.Keys | Sort-Object) -join ', '
if (-not $PSCmdlet.ShouldProcess($projectPath, "Save User Secrets ($summaryKeys)")) {
    return
}

$payload = $secrets | ConvertTo-Json -Compress
$startInfo = [System.Diagnostics.ProcessStartInfo]::new()
$startInfo.FileName = (Get-Command dotnet -ErrorAction Stop).Source
$startInfo.Arguments = 'user-secrets --project "' + $projectPath + '" set'
$startInfo.WorkingDirectory = $repositoryRoot
$startInfo.UseShellExecute = $false
$startInfo.CreateNoWindow = $true
$startInfo.RedirectStandardInput = $true
$startInfo.RedirectStandardOutput = $true
$startInfo.RedirectStandardError = $true

$process = [System.Diagnostics.Process]::Start($startInfo)
try {
    $process.StandardInput.WriteLine($payload)
    $process.StandardInput.Close()
    $null = $process.StandardOutput.ReadToEnd()
    $stderr = $process.StandardError.ReadToEnd()
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) {
        throw "Failed to save User Secrets: $stderr"
    }
} finally {
    $payload = $null
    $secrets = $null
    $process.Dispose()
}

Write-Host "Updated User Secrets ($summaryKeys) without printing private values." -ForegroundColor Green
Write-Host 'Restart the iCareX API to apply the new MaintenanceDelivery configuration.'
