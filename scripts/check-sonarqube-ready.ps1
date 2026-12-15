[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$ServerUrl
)

$ErrorActionPreference = 'Stop'
$uri = "$($ServerUrl.TrimEnd('/'))/api/system/status"

try {
    $response = Invoke-RestMethod -Uri $uri -TimeoutSec 15
}
catch {
    throw "Cannot query SonarQube at ${uri}: $($_.Exception.Message)"
}

if ($response.status -cne 'UP') {
    throw "SonarQube at $uri is not ready (status: $($response.status))."
}

Write-Host "SonarQube is ready at $uri."
