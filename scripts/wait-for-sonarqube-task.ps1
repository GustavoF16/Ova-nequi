[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$ServerUrl,

    [ValidateRange(1, 120)]
    [int]$TimeoutMinutes = 30,

    [ValidateRange(5, 120)]
    [int]$PollSeconds = 15
)

$ErrorActionPreference = 'Stop'
$report = '.scannerwork\report-task.txt'
if (-not (Test-Path -LiteralPath $report -PathType Leaf)) {
    throw 'SonarQube scanner did not produce its task report.'
}
if ([string]::IsNullOrWhiteSpace($env:SONAR_AUTH_TOKEN)) {
    throw 'Jenkins did not provide the SonarQube analysis token.'
}

$taskLines = @(Get-Content -LiteralPath $report | Where-Object { $_ -match '^ceTaskId=' })
if ($taskLines.Count -ne 1 -or $taskLines[0] -notmatch '^ceTaskId=([A-Za-z0-9_-]+)$') {
    throw 'SonarQube scanner task report has an invalid task ID.'
}
$taskId = $Matches[1]
$uri = "$($ServerUrl.TrimEnd('/'))/api/ce/task?id=$([Uri]::EscapeDataString($taskId))"
$auth = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("$($env:SONAR_AUTH_TOKEN):"))
$headers = @{ Authorization = "Basic $auth" }
$deadline = (Get-Date).AddMinutes($TimeoutMinutes)

do {
    try {
        $response = Invoke-RestMethod -Uri $uri -Headers $headers -TimeoutSec 15
    }
    catch {
        throw "Could not query the SonarQube analysis task: $($_.Exception.Message)"
    }

    switch ($response.task.status) {
        'SUCCESS' {
            Write-Host "SonarQube completed analysis task $taskId."
            return
        }
        'PENDING' { Write-Host "SonarQube task $taskId is pending." }
        'IN_PROGRESS' { Write-Host "SonarQube task $taskId is in progress." }
        'FAILED' { throw "SonarQube analysis task $taskId failed." }
        'CANCELED' { throw "SonarQube analysis task $taskId was canceled." }
        default { throw "SonarQube analysis task $taskId returned an unexpected status." }
    }

    if ((Get-Date) -ge $deadline) { break }
    Start-Sleep -Seconds $PollSeconds
} while ((Get-Date) -lt $deadline)

throw "Timed out waiting for SonarQube analysis task $taskId."
