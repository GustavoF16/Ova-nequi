$scriptPath = Join-Path $PSScriptRoot 'wait-for-github-actions.ps1'
$commit = '0123456789abcdef0123456789abcdef01234567'

function New-WorkflowRun {
    param(
        [string]$Path,
        [string]$Branch = 'Integration',
        [string]$Sha = $commit,
        [string]$Event = 'push',
        [string]$Status = 'completed',
        [string]$Conclusion = 'success',
        [string]$CreatedAt = '2026-01-01T00:00:00Z'
    )

    [pscustomobject]@{
        path = $Path
        head_branch = $Branch
        head_sha = $Sha
        event = $Event
        status = $Status
        conclusion = $Conclusion
        created_at = $CreatedAt
        run_number = 1
    }
}

Describe 'GitHub Actions deployment gate' {
    BeforeEach {
        $ci = New-WorkflowRun -Path '.github/workflows/ci.yml'
        $apk = New-WorkflowRun -Path '.github/workflows/android-apk.yml'
        Mock Start-Sleep { throw 'Still waiting for required workflow' }
    }

    It 'accepts successful CI and APK push runs for the exact commit and branch' {
        Mock Invoke-RestMethod { @{ workflow_runs = @($ci, $apk) } }

        { & $scriptPath -CommitSha $commit -Branch Integration } | Should Not Throw
        Assert-MockCalled Invoke-RestMethod -Times 1 -Exactly
    }

    It 'accepts the other supported deployment branches' {
        Mock Invoke-RestMethod { @{ workflow_runs = @($ci, $apk) } }

        foreach ($branch in @('Laboratory', 'main')) {
            $ci.head_branch = $branch
            $apk.head_branch = $branch
            { & $scriptPath -CommitSha $commit -Branch $branch } | Should Not Throw
        }
    }

    It 'blocks a failed APK even when CI succeeds' {
        $apk.conclusion = 'failure'
        Mock Invoke-RestMethod { @{ workflow_runs = @($ci, $apk) } }
        $message = ".github/workflows/android-apk.yml run #1 concluded 'failure' for commit $commit; deployment is blocked."

        { & $scriptPath -CommitSha $commit -Branch Integration } |
            Should Throw $message
    }

    It 'does not accept an APK from a different branch, commit or event' {
        $otherBranch = New-WorkflowRun -Path $apk.path -Branch 'Laboratory'
        $otherCommit = New-WorkflowRun -Path $apk.path -Sha ('a' * 40)
        $pullRequest = New-WorkflowRun -Path $apk.path -Event 'pull_request'
        Mock Invoke-RestMethod { @{ workflow_runs = @($ci, $otherBranch, $otherCommit, $pullRequest) } }

        { & $scriptPath -CommitSha $commit -Branch Integration } |
            Should Throw 'Still waiting for required workflow'
    }

    It 'waits when the APK is still running' {
        $apk.status = 'in_progress'
        $apk.conclusion = $null
        Mock Invoke-RestMethod { @{ workflow_runs = @($ci, $apk) } }

        { & $scriptPath -CommitSha $commit -Branch Integration } |
            Should Throw 'Still waiting for required workflow'
    }

    It 'uses the newest run for each required workflow' {
        $olderApk = New-WorkflowRun -Path $apk.path -CreatedAt '2025-01-01T00:00:00Z'
        $apk.conclusion = 'failure'
        Mock Invoke-RestMethod { @{ workflow_runs = @($ci, $olderApk, $apk) } }
        $message = ".github/workflows/android-apk.yml run #1 concluded 'failure' for commit $commit; deployment is blocked."

        { & $scriptPath -CommitSha $commit -Branch Integration } |
            Should Throw $message
    }

    It 'blocks deployment if GitHub Actions cannot be queried' {
        Mock Invoke-RestMethod { throw 'Network unavailable' }
        $message = "Could not query GitHub Actions for commit $commit`: Network unavailable"

        { & $scriptPath -CommitSha $commit -Branch Integration } | Should Throw $message
    }
}
