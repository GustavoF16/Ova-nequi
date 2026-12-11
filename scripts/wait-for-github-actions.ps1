[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[0-9a-f]{40}$')]
    [string]$CommitSha,

    [Parameter(Mandatory = $true)]
    [ValidateSet('Integration', 'Laboratory', 'main')]
    [string]$Branch,

    [ValidateRange(1, 120)]
    [int]$TimeoutMinutes = 60,

    [ValidateRange(5, 120)]
    [int]$PollSeconds = 30
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$deadline = (Get-Date).AddMinutes($TimeoutMinutes)
$encodedCommit = [Uri]::EscapeDataString($CommitSha)
$encodedBranch = [Uri]::EscapeDataString($Branch)
$uri = "https://api.github.com/repos/GustavoF16/Ova-nequi/actions/runs?head_sha=$encodedCommit&branch=$encodedBranch&event=push&per_page=100"
$headers = @{
    Accept = 'application/vnd.github+json'
    'X-GitHub-Api-Version' = '2022-11-28'
    'User-Agent' = 'Ova-Nequi-Jenkins'
}
$requiredWorkflows = @(
    '.github/workflows/ci.yml',
    '.github/workflows/android-apk.yml'
)

do {
    try {
        $response = Invoke-RestMethod -Uri $uri -Headers $headers -TimeoutSec 20
    }
    catch {
        throw "Could not query GitHub Actions for commit $CommitSha`: $($_.Exception.Message)"
    }

    $allSucceeded = $true
    foreach ($workflow in $requiredWorkflows) {
        $run = $response.workflow_runs |
            Where-Object {
                $_.path -eq $workflow -and
                $_.head_sha -eq $CommitSha -and
                $_.head_branch -ceq $Branch -and
                $_.event -eq 'push'
            } |
            Sort-Object { [DateTime]$_.created_at } -Descending |
            Select-Object -First 1

        if ($null -eq $run) {
            Write-Host "No push run found yet for $workflow on $Branch at $CommitSha."
            $allSucceeded = $false
        }
        elseif ($run.status -ne 'completed') {
            Write-Host "$workflow run #$($run.run_number) is $($run.status)."
            $allSucceeded = $false
        }
        elseif ($run.conclusion -ne 'success') {
            throw "$workflow run #$($run.run_number) concluded '$($run.conclusion)' for commit $CommitSha; deployment is blocked."
        }
        else {
            Write-Host "$workflow run #$($run.run_number) succeeded for $CommitSha."
        }
    }

    if ($allSucceeded) {
        Write-Host "All required GitHub Actions workflows succeeded for $CommitSha on $Branch."
        return
    }

    if ((Get-Date) -ge $deadline) {
        break
    }

    Start-Sleep -Seconds $PollSeconds
} while ((Get-Date) -lt $deadline)

throw "Timed out after $TimeoutMinutes minutes waiting for all required GitHub Actions workflows for commit $CommitSha; deployment is blocked."
