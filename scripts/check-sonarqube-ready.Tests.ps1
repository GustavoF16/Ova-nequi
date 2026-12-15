$scriptPath = Join-Path $PSScriptRoot 'check-sonarqube-ready.ps1'

Describe 'SonarQube readiness' {
    It 'accepts an operational server' {
        Mock Invoke-RestMethod { @{ status = 'UP' } }
        { & $scriptPath -ServerUrl 'http://localhost:9000/' } | Should Not Throw
        Assert-MockCalled Invoke-RestMethod -Times 1 -Exactly -ParameterFilter {
            $Uri -eq 'http://localhost:9000/api/system/status'
        }
    }

    It 'rejects a server that is starting' {
        Mock Invoke-RestMethod { @{ status = 'STARTING' } }
        { & $scriptPath -ServerUrl 'http://localhost:9000' } |
            Should Throw 'SonarQube at http://localhost:9000/api/system/status is not ready (status: STARTING).'
    }

    It 'reports an unreachable server' {
        Mock Invoke-RestMethod { throw 'Connection refused' }
        { & $scriptPath -ServerUrl 'http://localhost:9000' } |
            Should Throw 'Cannot query SonarQube at http://localhost:9000/api/system/status: Connection refused'
    }
}
