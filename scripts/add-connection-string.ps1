[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$ComposeFile,
    [string]$Service = 'postgres'
)
$ErrorActionPreference = 'Stop'
$repositoryRoot = Split-Path $PSScriptRoot -Parent
if (-not $ComposeFile) { $ComposeFile = Join-Path $repositoryRoot 'docker-compose.yml' }
$ComposeFile = (Resolve-Path -LiteralPath $ComposeFile).Path

# Capture sensitive output in memory; never echo Compose environment or native errors.
function Invoke-PrivateCommand([string]$Executable, [string]$CommandLine, [string]$InputJson) {
    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.FileName = $Executable
    $info.Arguments = $CommandLine
    $info.WorkingDirectory = $repositoryRoot
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.RedirectStandardInput = $true
    $process = [Diagnostics.Process]::Start($info)
    try {
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        if ($InputJson) { $process.StandardInput.WriteLine($InputJson) }
        $process.StandardInput.Close()
        $process.WaitForExit()
        $output = $stdout.GetAwaiter().GetResult()
        $null = $stderr.GetAwaiter().GetResult()
        return @{ ExitCode = $process.ExitCode; Output = $output }
    } finally { $process.Dispose() }
}

$docker = (Get-Command docker -ErrorAction Stop).Source
$dotnetCommand = Get-Command dotnet -ErrorAction SilentlyContinue
$dotnet = if ($dotnetCommand) { $dotnetCommand.Source } else { Join-Path $repositoryRoot 'tools/.local/dotnet/dotnet.exe' }
if (-not (Test-Path -LiteralPath $dotnet)) { throw 'Install .NET 10 or tools/.local/dotnet.' }
# Service names are interpolated into a native command line, so restrict their syntax.
if ($Service -notmatch '^[a-zA-Z0-9][a-zA-Z0-9_.-]*$') { throw 'Invalid Compose service name.' }
$composeArguments = 'compose -f "' + $ComposeFile + '"'
$result = Invoke-PrivateCommand $docker "$composeArguments config --format json"
if ($result.ExitCode -ne 0) { throw 'Cannot resolve Docker Compose configuration. Check Docker Compose and .env settings.' }
try { $configuration = $result.Output | ConvertFrom-Json } catch { throw 'Docker Compose did not return valid JSON.' }
$serviceConfiguration = $configuration.services.PSObject.Properties[$Service].Value
if (-not $serviceConfiguration) { throw 'PostgreSQL service not found in Docker Compose.' }
$environment = $serviceConfiguration.environment
foreach ($key in @('POSTGRES_DB', 'POSTGRES_USER', 'POSTGRES_PASSWORD')) {
    if ([string]::IsNullOrWhiteSpace([string]$environment.$key)) { throw "Compose must define $key directly; *_FILE credentials are not supported." }
}
$ports = @($serviceConfiguration.ports | Where-Object { $_.target -eq 5432 -and $_.protocol -eq 'tcp' })
if ($ports.Count -ne 1 -or -not $ports[0].published) { throw 'Compose must publish exactly one TCP port for PostgreSQL 5432.' }
$hostName = [string]$ports[0].host_ip
if (-not $hostName -or $hostName -eq '0.0.0.0') { $hostName = '127.0.0.1' }
if ($hostName -eq '::') { $hostName = '::1' }
$port = [string]$ports[0].published
# A running container can retain a different port from a previous POSTGRES_PORT value.
$runningPort = Invoke-PrivateCommand $docker "$composeArguments port $Service 5432"
if ($runningPort.ExitCode -eq 0 -and $runningPort.Output.Trim()) {
    $bindings = @($runningPort.Output.Trim() -split '\r?\n')
    if ($bindings.Count -ne 1 -or $bindings[0] -notmatch '^(?<host>.+):(?<port>\d+)$') { throw 'Ambiguous PostgreSQL port mapping; inspect docker compose ps.' }
    $hostName = $Matches.host.Trim('[', ']')
    if ($hostName -eq '0.0.0.0') { $hostName = '127.0.0.1' }
    if ($hostName -eq '::') { $hostName = '::1' }
    $port = $Matches.port
} else { Write-Host 'No running port mapping available; using resolved Compose configuration.' }
$portNumber = 0
if (-not [int]::TryParse($port, [ref]$portNumber) -or $portNumber -lt 1 -or $portNumber -gt 65535) { throw 'Compose published port must be a number between 1 and 65535.' }
# DbConnectionStringBuilder quotes passwords/database names containing ; or quotes.
$builder = [System.Data.Common.DbConnectionStringBuilder]::new()
$builder['Host'] = $hostName
$builder['Port'] = $portNumber
$builder['Database'] = [string]$environment.POSTGRES_DB
$builder['Username'] = [string]$environment.POSTGRES_USER
$builder['Password'] = [string]$environment.POSTGRES_PASSWORD
if ($PSCmdlet.ShouldProcess('ConnectionStrings:iCareX in API User Secrets', 'Save PostgreSQL connection from Docker Compose')) {
    $payload = @{ 'ConnectionStrings:iCareX' = $builder.ConnectionString } | ConvertTo-Json -Compress
    $project = Join-Path $repositoryRoot 'src/iCareX.Web/iCareX.Web.Api/iCareX.Web.Api.csproj'
    $saved = Invoke-PrivateCommand $dotnet ('user-secrets --project "' + $project + '" set') $payload
    if ($saved.ExitCode -ne 0) { throw 'Could not save User Secrets. Check .NET SDK and user profile permissions.' }
    Write-Host "Saved ConnectionStrings:iCareX from Compose (host $hostName, port $portNumber). Credentials were not printed."
    if ($env:ConnectionStrings__iCareX -or $env:ConnectionStrings__VehicleCare) {
        Write-Warning 'ConnectionStrings environment variables override User Secrets. Remove those overrides in your terminal if you want to use the saved settings.'
    }
}
