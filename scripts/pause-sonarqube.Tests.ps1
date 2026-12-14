. (Join-Path $PSScriptRoot 'pause-sonarqube.ps1')
$sha = '0123456789abcdef0123456789abcdef01234567'

function New-ExportFixture {
    param(
        [string]$Root,
        [string]$BranchName,
        [string]$Sha,
        [string]$Estado = 'completado',
        [string]$PointerSha = ''
    )

    if ([string]::IsNullOrWhiteSpace($PointerSha)) { $PointerSha = $Sha }
    New-Item -ItemType Directory -Path $Root -Force | Out-Null
    $folderName = "20261214-100000_${BranchName}_$($Sha.Substring(0, 7))"
    $runFolder = Join-Path $Root $folderName
    New-Item -ItemType Directory -Path $runFolder -Force | Out-Null
    Set-Content -Path (Join-Path $runFolder 'hallazgos.json') -Value '{"issuesTotal":0}' -Encoding UTF8
    Set-Content -Path (Join-Path $runFolder 'metricas.json') -Value '{"measures":[]}' -Encoding UTF8
    [ordered]@{
        rama = $BranchName; commit = $Sha; proyecto = 'OVA-Nequi-Integration'
        fecha = '2026-12-14 10:00:00'; resultadoAnalisis = 'SUCCESS'
        qualityGate = 'OK'; totalHallazgos = 0
        archivos = @('hallazgos.json', 'metricas.json', 'manifiesto.json')
        estado = $Estado
    } | ConvertTo-Json -Depth 5 | Set-Content -Path (Join-Path $runFolder 'manifiesto.json') -Encoding UTF8
    [ordered]@{
        carpeta = $folderName; manifiesto = 'manifiesto.json'
        rama = $BranchName; commit = $PointerSha; fecha = '2026-12-14 10:00:00'
        resultado = 'SUCCESS'; estado = $Estado
    } | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $Root 'ultimo-manifiesto.json') -Encoding UTF8
    return $runFolder
}

function Get-RecordedPauseState {
    Get-Content -LiteralPath $script:statePath -Raw | ConvertFrom-Json
}

# Docker mock whose containers really stop: inspect reports 'false' once a container was stopped.
function New-StoppableDockerMock {
    param([string[]]$Running = @('sonarqube', 'sonarqube-db'))

    # Mock bodies cannot see the variables of this function, so the state lives in $script: scope.
    $script:runningNames = @($Running)
    $script:stopped = @()
    Mock Invoke-DockerCommand {
        switch ($Arguments[0]) {
            'ps' { return @($script:runningNames) }
            'inspect' { if ($script:stopped -contains $Arguments[-1]) { return 'false' } ; return 'true' }
            'stop' { $script:stopped += $Arguments[-1] }
            default { throw "Unexpected Docker operation: $($Arguments -join ' ')" }
        }
    }
}

Describe 'SonarQube pause before the Docker build' {
    BeforeEach {
        $script:root = Join-Path $TestDrive 'reportes'
        $script:statePath = Join-Path $TestDrive 'pause-state.json'
        $script:stopped = @()
        Mock Start-Sleep {}
        Mock Wait-SonarLock { [PSCustomObject]@{ Status = 'Mine'; Holder = 'OVA-Nequi-Integration#7' } }
        Mock Exit-SonarLock { $true }
    }

    It 'refuses to stop SonarQube when the export pointer is missing' {
        New-Item -ItemType Directory -Path $script:root -Force | Out-Null
        Mock Invoke-DockerCommand { throw 'Docker must not be called' }

        { Invoke-SonarPause -Root $script:root -Path $script:statePath -BranchName 'Integration' `
                -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') -WaitMinutes 1 -SleepSeconds 1 -WindowMinutes 15 } |
            Should Throw 'No SonarQube export pointer found'
        Test-Path -LiteralPath $script:statePath | Should Be $false
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It
    }

    It 'refuses to stop SonarQube when the export belongs to another commit' {
        $null = New-ExportFixture -Root $script:root -BranchName 'Integration' -Sha $sha `
            -PointerSha 'ffffffffffffffffffffffffffffffffffffffff'
        Mock Invoke-DockerCommand { throw 'Docker must not be called' }

        { Invoke-SonarPause -Root $script:root -Path $script:statePath -BranchName 'Integration' `
                -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') -WaitMinutes 1 -SleepSeconds 1 -WindowMinutes 15 } |
            Should Throw 'belongs to'
        Test-Path -LiteralPath $script:statePath | Should Be $false
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It
    }

    It 'refuses to stop SonarQube when a report file is missing' {
        $runFolder = New-ExportFixture -Root $script:root -BranchName 'Integration' -Sha $sha
        Remove-Item -Path (Join-Path $runFolder 'metricas.json')
        Mock Invoke-DockerCommand { throw 'Docker must not be called' }

        { Invoke-SonarPause -Root $script:root -Path $script:statePath -BranchName 'Integration' `
                -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') -WaitMinutes 1 -SleepSeconds 1 -WindowMinutes 15 } |
            Should Throw 'metricas.json is missing or empty'
        Test-Path -LiteralPath $script:statePath | Should Be $false
    }

    It 'stops both SonarQube containers when no other build is active and releases the lock' {
        $null = New-ExportFixture -Root $script:root -BranchName 'Integration' -Sha $sha
        Mock Get-ActiveJenkinsBuilds { @() }
        New-StoppableDockerMock -Running @('sonarqube', 'sonarqube-db', 'ova-nequi-integration')

        Invoke-SonarPause -Root $script:root -Path $script:statePath -BranchName 'Integration' `
            -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') -WaitMinutes 1 -SleepSeconds 1 -WindowMinutes 15

        ($script:stopped -join ',') | Should Be 'sonarqube,sonarqube-db'
        $state = Get-RecordedPauseState
        $state.estado | Should Be 'pausado'
        $state.rama | Should Be 'Integration'
        $state.commit | Should Be $sha
        @($state.contenedores).Count | Should Be 2
        Assert-MockCalled Invoke-DockerCommand -Times 2 -Exactly -Scope It -ParameterFilter {
            $Arguments[0] -eq 'stop'
        }
        Assert-MockCalled Exit-SonarLock -Times 1 -Exactly -Scope It
    }

    It 'skips the pause when another build is still active after the wait' {
        $null = New-ExportFixture -Root $script:root -BranchName 'Integration' -Sha $sha
        Mock Get-ActiveJenkinsBuilds { @('OVA-Nequi-Pipeline#21') }
        Mock Invoke-DockerCommand { throw 'Docker must not be called' }

        Invoke-SonarPause -Root $script:root -Path $script:statePath -BranchName 'Integration' `
            -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') -WaitMinutes 0 -SleepSeconds 1 -WindowMinutes 15

        $state = Get-RecordedPauseState
        $state.estado | Should Be 'omitido'
        $state.detalle | Should Be 'builds activos: OVA-Nequi-Pipeline#21'
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It
        Assert-MockCalled Exit-SonarLock -Times 1 -Exactly -Scope It
    }

    It 'waits for the other build and then pauses' {
        $null = New-ExportFixture -Root $script:root -BranchName 'Integration' -Sha $sha
        $script:calls = 0
        Mock Get-ActiveJenkinsBuilds {
            $script:calls++
            if ($script:calls -eq 1) { return @('OVA-Nequi-Pipeline#21') }
            return @()
        }
        New-StoppableDockerMock

        Invoke-SonarPause -Root $script:root -Path $script:statePath -BranchName 'Integration' `
            -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') -WaitMinutes 10 -SleepSeconds 1 -WindowMinutes 15

        $script:stopped.Count | Should Be 2
        Assert-MockCalled Start-Sleep -Times 1 -Exactly -Scope It
        (Get-RecordedPauseState).estado | Should Be 'pausado'
    }

    It 'records the pause state before stopping and keeps it when Docker fails' {
        $null = New-ExportFixture -Root $script:root -BranchName 'Integration' -Sha $sha
        $script:stateSeenAtStop = $null
        Mock Get-ActiveJenkinsBuilds { @() }
        Mock Invoke-DockerCommand {
            switch ($Arguments[0]) {
                'ps' { return @('sonarqube', 'sonarqube-db') }
                'inspect' { return 'true' }
                'stop' {
                    $script:stateSeenAtStop = Get-Content -LiteralPath $script:statePath -Raw
                    throw 'Docker daemon unreachable'
                }
                default { throw "Unexpected Docker operation: $($Arguments -join ' ')" }
            }
        }

        { Invoke-SonarPause -Root $script:root -Path $script:statePath -BranchName 'Integration' `
                -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') -WaitMinutes 1 -SleepSeconds 1 -WindowMinutes 15 } |
            Should Throw 'Docker daemon unreachable'

        $script:stateSeenAtStop | Should Not BeNullOrEmpty
        ($script:stateSeenAtStop | ConvertFrom-Json).estado | Should Be 'pausando'
        $final = Get-RecordedPauseState
        $final.estado | Should Be 'error'
        $final.detalle | Should Be 'Docker daemon unreachable'
        @($final.contenedores).Count | Should Be 2
        Assert-MockCalled Exit-SonarLock -Times 1 -Exactly -Scope It
    }

    It 'does nothing when SonarQube is already stopped' {
        $null = New-ExportFixture -Root $script:root -BranchName 'Integration' -Sha $sha
        Mock Get-ActiveJenkinsBuilds { @() }
        Mock Invoke-DockerCommand {
            switch ($Arguments[0]) {
                'ps' { return @('sonarqube', 'sonarqube-db') }
                'inspect' { return 'false' }
                default { throw "Unexpected Docker operation: $($Arguments -join ' ')" }
            }
        }

        Invoke-SonarPause -Root $script:root -Path $script:statePath -BranchName 'Integration' `
            -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') -WaitMinutes 1 -SleepSeconds 1 -WindowMinutes 15

        (Get-RecordedPauseState).estado | Should Be 'nada-que-pausar'
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It -ParameterFilter {
            $Arguments[0] -eq 'stop'
        }
    }

    It 'requires a branch and commit before touching anything' {
        Mock Invoke-DockerCommand { throw 'Docker must not be called' }
        { Invoke-SonarPause -Root $script:root -Path $script:statePath -BranchName '' `
                -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') -WaitMinutes 1 -SleepSeconds 1 -WindowMinutes 15 } |
            Should Throw 'Branch and CommitSha are required'
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It
    }

    # A root without any export proves that the final cleanup does not require a report.
    It 'stops SonarQube at the end of the pipeline without requiring an export' {
        Mock Get-ActiveJenkinsBuilds { @() }
        New-StoppableDockerMock

        Invoke-SonarPause -Root (Join-Path $TestDrive 'final-cleanup-reports') -Path $script:statePath `
            -BranchName 'Integration' -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') `
            -WaitMinutes 10 -SleepSeconds 1 -WindowMinutes 15 -FinalStop

        ($script:stopped -join ',') | Should Be 'sonarqube,sonarqube-db'
        $state = Get-RecordedPauseState
        $state.estado | Should Be 'pausado'
        $state.detalle | Should Be 'final cleanup after the pipeline'
        Assert-MockCalled Exit-SonarLock -Times 1 -Exactly -Scope It
    }

    It 'leaves SonarQube running at the end when another build still needs it' {
        Mock Get-ActiveJenkinsBuilds { @('OVA-Nequi-Pipeline#21') }
        Mock Invoke-DockerCommand { throw 'Docker must not be called' }

        Invoke-SonarPause -Root (Join-Path $TestDrive 'final-cleanup-reports') -Path $script:statePath `
            -BranchName 'Integration' -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') `
            -WaitMinutes 10 -SleepSeconds 1 -WindowMinutes 15 -FinalStop

        (Get-RecordedPauseState).estado | Should Be 'omitido'
        Assert-MockCalled Start-Sleep -Times 0 -Exactly -Scope It
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It
    }

    # Last on purpose: its mocks replace the lock and must not leak into the other cases.
    It 'leaves SonarQube running when another build holds the SonarQube lock' {
        $null = New-ExportFixture -Root $script:root -BranchName 'Integration' -Sha $sha
        Mock Wait-SonarLock { throw 'SonarQube is in use by OVA-Nequi-Pipeline#21; its lock was not released within 0 minute(s).' }
        Mock Get-SonarLockState { [PSCustomObject]@{ Status = 'Held'; Holder = 'OVA-Nequi-Pipeline#21'; Path = 'unused' } }
        Mock Invoke-DockerCommand { throw 'Docker must not be called' }

        Invoke-SonarPause -Root $script:root -Path $script:statePath -BranchName 'Integration' `
            -Sha $sha -JenkinsHome (Join-Path $TestDrive 'jenkins') -WaitMinutes 10 -SleepSeconds 1 -WindowMinutes 15

        $state = Get-RecordedPauseState
        $state.estado | Should Be 'omitido'
        $state.detalle | Should Be 'bloqueo de SonarQube en uso por OVA-Nequi-Pipeline#21'
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It
        Assert-MockCalled Exit-SonarLock -Times 0 -Exactly -Scope It
    }
}

# Pester 3.4 keeps mocks registered inside an It alive for the rest of the Describe, so the
# filesystem scan runs in its own Describe against the real Get-ActiveJenkinsBuilds.
Describe 'Active Jenkins build scan' {
    It 'excludes the current build from the active build scan' {
        $jobsRoot = Join-Path $TestDrive 'jenkins\jobs'
        $current = Join-Path $jobsRoot 'OVA-Nequi-Integration\builds\7'
        $other = Join-Path $jobsRoot 'OVA-Nequi-Pipeline\builds\21'
        $stale = Join-Path $jobsRoot 'OVA-Nequi-Integration\builds\6'
        $done = Join-Path $jobsRoot 'OVA-Nequi-Integration\builds\5'
        foreach ($dir in @($current, $other, $stale, $done)) {
            New-Item -ItemType Directory -Path $dir -Force | Out-Null
            Set-Content -Path (Join-Path $dir 'log') -Value 'log'
        }
        Set-Content -Path (Join-Path $done 'workflow-completed') -Value 'ok'
        (Get-Item -Path (Join-Path $stale 'log')).LastWriteTime = (Get-Date).AddHours(-3)

        $active = @(Get-ActiveJenkinsBuilds -JenkinsHome (Join-Path $TestDrive 'jenkins') `
                -CurrentJob 'OVA-Nequi-Integration' -CurrentBuild '7' -WindowMinutes 15)

        $active.Count | Should Be 1
        $active[0] | Should Be 'OVA-Nequi-Pipeline#21'
    }

    It 'ignores builds that are only waiting for the SonarQube lock' {
        $jobsRoot = Join-Path $TestDrive 'jenkins\jobs'
        $waiting = Join-Path $jobsRoot 'OVA-Nequi-Pipeline\builds\21'
        New-Item -ItemType Directory -Path $waiting -Force | Out-Null
        Set-Content -Path (Join-Path $waiting 'log') -Value 'log'
        $lockDir = Join-Path $TestDrive 'lock'
        New-Item -ItemType Directory -Path $lockDir -Force | Out-Null
        Set-Content -LiteralPath (Get-SonarWaitMarkerPath -LockDirectory $lockDir -Job 'OVA-Nequi-Pipeline' -Build '21') -Value 'waiting'

        $active = @(Get-ActiveJenkinsBuilds -JenkinsHome (Join-Path $TestDrive 'jenkins') `
                -CurrentJob 'OVA-Nequi-Integration' -CurrentBuild '7' -WindowMinutes 15 -LockDirectory $lockDir)

        $active.Count | Should Be 0
    }
}
