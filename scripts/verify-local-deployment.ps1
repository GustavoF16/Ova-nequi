[CmdletBinding()]
param(
    [ValidateSet('Integration', 'Laboratory', 'main')]
    [string]$Branch = 'main',

    [ValidateRange(1, 10)]
    [int]$PollSeconds = 2,

    [ValidateRange(1, 10)]
    [int]$TimeoutMinutes = 1
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'environment-ports.ps1')

$port = $EnvironmentPorts[$Branch]
$friendlyUrl = $EnvironmentUrls[$Branch]
$uri = "http://127.0.0.1:$port/login"
$deadline = (Get-Date).AddMinutes($TimeoutMinutes)
$lastError = 'The application has not responded yet.'

do {
    try {
        $response = Invoke-WebRequest -Uri $uri -UseBasicParsing -TimeoutSec 5

        if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300) {
            Write-Host "Deployment smoke test passed: $Branch ($friendlyUrl) returned HTTP $($response.StatusCode)."
            exit 0
        }

        $lastError = "Unexpected HTTP status $($response.StatusCode)."
    }
    catch {
        $lastError = $_.Exception.Message
        Write-Host "Application is not ready yet: $lastError"
    }

    if ((Get-Date) -ge $deadline) {
        break
    }

    Start-Sleep -Seconds $PollSeconds
} while ((Get-Date) -lt $deadline)

Write-Error "Deployment smoke test failed for $Branch (${friendlyUrl}, comprobado en ${uri}): $lastError"
exit 1
