$scriptPath = Join-Path $PSScriptRoot 'wait-for-sonarqube-task.ps1'

Describe 'SonarQube analysis task gate' {
    BeforeEach {
        $script:oldSonarToken = $env:SONAR_AUTH_TOKEN
        $env:SONAR_AUTH_TOKEN = 'test-token'
        Mock Test-Path { $true }
        Mock Get-Content { 'ceTaskId=task-123' }
        Mock Start-Sleep { throw 'Still waiting for task' }
    }

    AfterEach {
        $env:SONAR_AUTH_TOKEN = $script:oldSonarToken
    }

    It 'accepts a completed successful analysis' {
        Mock Invoke-RestMethod { @{ task = @{ status = 'SUCCESS' } } }
        { & $scriptPath -ServerUrl 'http://localhost:9000' } | Should Not Throw
        Assert-MockCalled Invoke-RestMethod -Times 1 -Exactly -Scope It -ParameterFilter {
            $Uri -eq 'http://localhost:9000/api/ce/task?id=task-123'
        }
    }

    It 'blocks a failed server-side analysis' {
        Mock Invoke-RestMethod { @{ task = @{ status = 'FAILED' } } }
        { & $scriptPath -ServerUrl 'http://localhost:9000' } |
            Should Throw 'SonarQube analysis task task-123 failed.'
    }

    It 'waits while the server is still processing the analysis' {
        Mock Invoke-RestMethod { @{ task = @{ status = 'IN_PROGRESS' } } }
        { & $scriptPath -ServerUrl 'http://localhost:9000' } | Should Throw 'Still waiting for task'
    }

    It 'blocks an invalid task report' {
        Mock Get-Content { 'ceTaskId=../wrong' }
        { & $scriptPath -ServerUrl 'http://localhost:9000' } |
            Should Throw 'SonarQube scanner task report has an invalid task ID.'
    }
}
