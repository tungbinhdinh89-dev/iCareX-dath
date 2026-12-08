# Dependency-free regression checks. No real secrets writes, Docker changes or DB mutations.
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$scriptsRoot = Join-Path $root 'scripts'
$count = 0
function Assert([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
    $script:count++
}
Get-ChildItem $scriptsRoot -Filter '*.ps1' -Recurse | ForEach-Object {
    $tokens = $null; $parseErrors = $null
    $null = [Management.Automation.Language.Parser]::ParseFile($_.FullName, [ref]$tokens, [ref]$parseErrors)
    Assert ($parseErrors.Count -eq 0) "Invalid PowerShell syntax: $($_.Name)"
}

$source = Get-Content (Join-Path $scriptsRoot 'run.ps1') -Raw
$prefix = $source.Substring(0, $source.IndexOf('$ProgressPreference'))
$probe = [scriptblock]::Create($prefix + "`nreturn " + '$Only')
foreach ($case in @(
    @{ Arguments = ''; Expected = 'Both' },
    @{ Arguments = '--frontend'; Expected = 'Frontend' },
    @{ Arguments = '--backend'; Expected = 'Backend' },
    @{ Arguments = '-Frontend'; Expected = 'Frontend' },
    @{ Arguments = '-Backend'; Expected = 'Backend' },
    @{ Arguments = '-Only Backend'; Expected = 'Backend' },
    @{ Arguments = '--frontend -BackendPort 5081'; Expected = 'Frontend' }
)) {
    $actual = & ([scriptblock]::Create('& $probe ' + $case.Arguments))
    Assert ($actual -eq $case.Expected) "Incorrect service selection: $($case.Arguments)"
}
foreach ($arguments in @('--frontend --backend', '--frontend -Only Frontend', '--unknown', '-FrontendPort 0')) {
    $failed = $false
    try { & ([scriptblock]::Create('& $probe ' + $arguments)) } catch { $failed = $true }
    Assert $failed "Invalid arguments accepted: $arguments"
}

# Replace only native process execution in memory; run the real Compose parsing and secret payload logic.
$testState = @{ Scenario = ''; Payload = $null }
$setupPath = Join-Path $scriptsRoot 'add-connection-string.ps1'
$setupSource = Get-Content $setupPath -Raw
$tokens = $null; $parseErrors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($setupPath, [ref]$tokens, [ref]$parseErrors)
$nativeFunction = $ast.Find({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Invoke-PrivateCommand' }, $true)
$mock = @'
function Invoke-PrivateCommand([string]$Executable, [string]$CommandLine, [string]$InputJson) {
    if ($CommandLine -like '* config --format json') {
        if ($testState.Scenario -eq 'bad-config') { return @{ ExitCode = 1; Output = '' } }
        $environment = @{ POSTGRES_DB = 'test-db'; POSTGRES_USER = 'test-user'; POSTGRES_PASSWORD = 'test;"quoted' }
        if ($testState.Scenario -eq 'missing-password') { $environment.Remove('POSTGRES_PASSWORD') }
        $config = @{ services = @{ postgres = @{ environment = $environment; ports = @(@{ target = 5432; published = '5432'; protocol = 'tcp'; host_ip = '127.0.0.1' }) } } }
        return @{ ExitCode = 0; Output = ($config | ConvertTo-Json -Depth 8) }
    }
    if ($CommandLine -like '* port postgres 5432') {
        if ($testState.Scenario -eq 'stopped') { return @{ ExitCode = 1; Output = '' } }
        return @{ ExitCode = 0; Output = '127.0.0.1:5433' }
    }
    if ($CommandLine -like 'user-secrets *') {
        $testState.Payload = $InputJson | ConvertFrom-Json
        return @{ ExitCode = 0; Output = '' }
    }
    throw 'Unexpected native command'
}
'@
$setupSource = $setupSource.Replace('$repositoryRoot = Split-Path $PSScriptRoot -Parent', ('$repositoryRoot = ' + "'" + $root.Replace("'", "''") + "'"))
$setup = [scriptblock]::Create($setupSource.Replace($nativeFunction.Extent.Text, $mock))
foreach ($scenario in @('running', 'stopped')) {
    $testState.Scenario = $scenario
    $testState.Payload = $null
    & $setup -ComposeFile (Join-Path $root 'docker-compose.yml')
    $connection = [System.Data.Common.DbConnectionStringBuilder]::new()
    $connection.set_ConnectionString($testState.Payload.'ConnectionStrings:iCareX')
    $expectedPort = if ($scenario -eq 'running') { '5433' } else { '5432' }
    Assert ([string]$connection['Port'] -eq $expectedPort) "Incorrect port selection: expected $expectedPort, got $($connection['Port']); scenario $scenario"
    Assert ($connection['Password'] -ceq 'test;"quoted') 'Password was incorrectly escaped'
    Assert ($connection['Database'] -eq 'test-db') 'Database was not read from Compose'
}
$testState.Scenario = 'running'
$testState.Payload = $null
& $setup -ComposeFile (Join-Path $root 'docker-compose.yml') -WhatIf
Assert ($null -eq $testState.Payload) 'WhatIf wrote secrets'
& $setup -WhatIf
Assert ($null -eq $testState.Payload) 'Default Compose path with WhatIf wrote secrets'
foreach ($scenario in @('bad-config', 'missing-password')) {
    $testState.Scenario = $scenario
    $testState.Payload = $null
    $failed = $false
    try { & $setup -ComposeFile (Join-Path $root 'docker-compose.yml') } catch { $failed = $true }
    Assert ($failed -and $null -eq $testState.Payload) 'Invalid Compose configuration was accepted'
}
# Fresh clones do not track .config; exercise the bootstrap with native commands stubbed.
$backendAst = [Management.Automation.Language.Parser]::ParseFile((Join-Path $scriptsRoot 'be.ps1'), [ref]$tokens, [ref]$parseErrors)
$restoreFunction = $backendAst.Find({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Restore-EfTool' }, $true)
$bootstrapState = @{ Exists = $false; Commands = [Collections.Generic.List[string]]::new(); Packages = (Get-Content (Join-Path $root 'Directory.Packages.props') -Raw) }
$bootstrapMocks = @'
function Test-Path { param([string]$LiteralPath) return $bootstrapState.Exists }
function Get-Content { param([string]$LiteralPath, [switch]$Raw) return $bootstrapState.Packages }
function Invoke-Dotnet([string[]]$CommandArguments) { $bootstrapState.Commands.Add(($CommandArguments -join ' ')) }
'@
$bootstrapProbe = [scriptblock]::Create($bootstrapMocks + "`n" + $restoreFunction.Extent.Text + "`nRestore-EfTool")
& $bootstrapProbe
Assert ($bootstrapState.Commands.Count -eq 2) 'Fresh clone did not create a local EF tool manifest'
Assert ($bootstrapState.Commands[0] -eq 'new tool-manifest') 'Incorrect manifest bootstrap command'
Assert ($bootstrapState.Commands[1] -eq 'tool install dotnet-ef --version 10.0.14') 'EF tool version differs from central packages'
$bootstrapState.Exists = $true
$bootstrapState.Commands.Clear()
& $bootstrapProbe
Assert ($bootstrapState.Commands.Count -eq 1 -and $bootstrapState.Commands[0] -eq 'tool restore') 'Existing manifest was not reused'
Write-Host "PASS: $count checks; no database changes or secret writes."
