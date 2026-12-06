[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[0-9a-f]{40}$')]
    [string]$CommitSha,

    [Parameter(Mandatory = $true)]
    [ValidateSet('main')]
    [string]$Branch,

    [ValidateRange(1, 60)]
    [int]$TimeoutMinutes = 15,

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

do {
    try {
        $response = Invoke-RestMethod -Uri $uri -Headers $headers -TimeoutSec 20
    }
    catch {
        Write-Error "Could not query GitHub Actions for commit $CommitSha`: $($_.Exception.Message)"
        exit 1
    }

    $run = $response.workflow_runs |
        Where-Object {
            $_.path -eq '.github/workflows/ci.yml' -and
            $_.head_sha -eq $CommitSha -and
            $_.head_branch -eq $Branch -and
            $_.event -eq 'push'
        } |
        Sort-Object { [DateTime]$_.created_at } -Descending |
        Select-Object -First 1

    if ($null -ne $run) {
        Write-Host "GitHub Actions run #$($run.run_number) for $CommitSha is $($run.status)."

        if ($run.status -eq 'completed') {
            if ($run.conclusion -eq 'success') {
                Write-Host "GitHub Actions succeeded for commit $CommitSha."
                exit 0
            }

            Write-Error "GitHub Actions concluded '$($run.conclusion)' for commit $CommitSha; deployment is blocked."
            exit 1
        }
    }
    else {
        Write-Host "No GitHub Actions push run found yet for commit $CommitSha on $Branch."
    }

    if ((Get-Date) -ge $deadline) {
        break
    }

    Start-Sleep -Seconds $PollSeconds
} while ((Get-Date) -lt $deadline)

Write-Error "Timed out after $TimeoutMinutes minutes waiting for GitHub Actions success for commit $CommitSha; deployment is blocked."
exit 1
