. (Join-Path $PSScriptRoot 'start-sonarqube.ps1')

function Invoke-SonarStartForTest {
    param([int]$Timeout = 5)

    Invoke-SonarStart -Path $script:statePath -Uri 'http://localhost:9000' -Timeout $Timeout -SleepSeconds 1 `
        -JenkinsHome (Join-Path $TestDrive 'jenkins') -LockDirectory (Join-Path $TestDrive 'lock') `
        -LockWaitMinutes 0 -LockPollSeconds 5 -LockWindowMinutes 15
}

function Get-RecordedState {
    Get-Content -LiteralPath $script:statePath -Raw | ConvertFrom-Json
}

Describe 'SonarQube start before the analysis' {
    BeforeEach {
        $script:statePath = Join-Path $TestDrive 'pause-state.json'
        $script:existing = @('sonarqube-db', 'sonarqube')
        $script:running = @{ 'sonarqube-db' = $false; 'sonarqube' = $false }
        $script:started = @()
        $script:calls = @()
        Mock Start-Sleep {}
        Mock Test-SonarQubeReady { $true }
        Mock Wait-SonarLock { [PSCustomObject]@{ Status = 'Mine'; Holder = 'OVA-Nequi-Integration#7' } }
        Mock Exit-SonarLock { $true }
        Mock Invoke-DockerCommand {
            $script:calls += $Arguments[0]
            switch ($Arguments[0]) {
                'ps' { return @($script:existing) }
                'inspect' { return $script:running[$Arguments[-1]].ToString().ToLowerInvariant() }
                'start' {
                    $script:running[$Arguments[-1]] = $true
                    $script:started += $Arguments[-1]
                }
                default { throw "Unexpected Docker operation: $($Arguments -join ' ')" }
            }
        }
    }

    It 'starts the database first and then SonarQube when both are stopped' {
        Invoke-SonarStartForTest

        ($script:started -join ',') | Should Be 'sonarqube-db,sonarqube'
        $state = Get-RecordedState
        $state.estado | Should Be 'iniciado'
        @($state.contenedores).Count | Should Be 2
    }

    It 'does not restart containers that are already running' {
        $script:running['sonarqube-db'] = $true
        $script:running['sonarqube'] = $true

        Invoke-SonarStartForTest

        $script:started.Count | Should Be 0
        (Get-RecordedState).estado | Should Be 'iniciado'
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It -ParameterFilter {
            $Arguments[0] -eq 'start'
        }
    }

    It 'starts only the container that is stopped' {
        $script:running['sonarqube-db'] = $true

        Invoke-SonarStartForTest

        ($script:started -join ',') | Should Be 'sonarqube'
    }

    It 'never starts containers other than the two SonarQube ones' {
        $script:existing = @('sonarqube-db', 'sonarqube', 'ova-nequi-integration', 'ova-nequi-app')

        Invoke-SonarStartForTest

        ($script:started -join ',') | Should Be 'sonarqube-db,sonarqube'
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It -ParameterFilter {
            $Arguments[-1] -in @('ova-nequi-integration', 'ova-nequi-app')
        }
    }

    It 'refuses to continue when a SonarQube container does not exist' {
        $script:existing = @('sonarqube')

        { Invoke-SonarStartForTest } | Should Throw 'does not exist'
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It -ParameterFilter {
            $Arguments[0] -eq 'start'
        }
    }

    It 'takes the SonarQube lock before touching any container' {
        Mock Wait-SonarLock {
            $script:calls += 'lock'
            [PSCustomObject]@{ Status = 'Mine'; Holder = 'OVA-Nequi-Integration#7' }
        }

        Invoke-SonarStartForTest

        ($script:calls -join ',') | Should Be 'lock,ps,inspect,inspect,start,start'
    }
}

# Pester 3.4 keeps mocks registered inside an It alive for the rest of the Describe, so the
# readiness and lock variations come after the cases that only use the defaults.
Describe 'SonarQube start wait' {
    BeforeEach {
        $script:statePath = Join-Path $TestDrive 'pause-state.json'
        Mock Start-Sleep {}
        Mock Test-SonarQubeReady { $true }
        Mock Wait-SonarLock { [PSCustomObject]@{ Status = 'Mine'; Holder = 'OVA-Nequi-Integration#7' } }
        Mock Exit-SonarLock { $true }
        Mock Invoke-DockerCommand {
            switch ($Arguments[0]) {
                'ps' { return @('sonarqube-db', 'sonarqube') }
                'inspect' { return 'true' }
                default { throw "Unexpected Docker operation: $($Arguments -join ' ')" }
            }
        }
    }

    It 'waits while SonarQube is still starting' {
        $script:readyCalls = 0
        Mock Test-SonarQubeReady {
            $script:readyCalls = $script:readyCalls + 1
            return ($script:readyCalls -ge 3)
        }

        Invoke-SonarStartForTest

        Assert-MockCalled Start-Sleep -Times 2 -Exactly -Scope It
        (Get-RecordedState).estado | Should Be 'iniciado'
        Assert-MockCalled Exit-SonarLock -Times 0 -Exactly -Scope It
    }

    It 'blocks and records the error when SonarQube never becomes ready' {
        Mock Test-SonarQubeReady { $false }

        { Invoke-SonarStartForTest -Timeout 0 } | Should Throw 'did not become ready'

        (Get-RecordedState).estado | Should Be 'error'
        Assert-MockCalled Start-Sleep -Times 0 -Exactly -Scope It
    }

    It 'releases the SonarQube lock when SonarQube never becomes ready' {
        Mock Test-SonarQubeReady { $false }

        { Invoke-SonarStartForTest -Timeout 0 } | Should Throw 'did not become ready'

        Assert-MockCalled Exit-SonarLock -Times 1 -Exactly -Scope It
    }

    It 'does not start anything while another build holds the SonarQube lock' {
        Mock Wait-SonarLock { throw 'SonarQube is in use by OVA-Nequi-Pipeline#21; its lock was not released within 15 minute(s).' }

        { Invoke-SonarStartForTest } | Should Throw 'in use by OVA-Nequi-Pipeline#21'

        Assert-MockCalled Exit-SonarLock -Times 0 -Exactly -Scope It
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It
    }
}

# The readiness probe is tested against the real Test-SonarQubeReady, so it lives apart
# from the Describes that replace it with a mock.
Describe 'SonarQube readiness probe' {
    It 'reports SonarQube as ready only when the status is UP' {
        Mock Invoke-RestMethod { @{ status = 'UP' } }
        Test-SonarQubeReady -Uri 'http://localhost:9000' | Should Be $true
        Assert-MockCalled Invoke-RestMethod -Times 1 -Exactly -Scope It -ParameterFilter {
            $Uri -eq 'http://localhost:9000/api/system/status'
        }
    }

    It 'treats an unreachable SonarQube as not ready instead of failing' {
        Mock Invoke-RestMethod { throw 'Connection refused' }
        Test-SonarQubeReady -Uri 'http://localhost:9000' | Should Be $false
    }

    It 'treats a starting SonarQube as not ready' {
        Mock Invoke-RestMethod { @{ status = 'STARTING' } }
        Test-SonarQubeReady -Uri 'http://localhost:9000' | Should Be $false
    }
}
