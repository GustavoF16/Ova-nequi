. (Join-Path $PSScriptRoot 'sonarqube-lock.ps1')

function New-FakeJenkinsBuild {
    param(
        [string]$Job,
        [string]$Build,
        [switch]$Completed,
        [int]$LogAgeMinutes = 0
    )

    $dir = Join-Path (Join-Path (Join-Path $script:jenkins 'jobs') $Job) 'builds'
    $dir = Join-Path $dir $Build
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    $log = Join-Path $dir 'log'
    Set-Content -LiteralPath $log -Value 'log'
    (Get-Item -LiteralPath $log).LastWriteTime = (Get-Date).AddMinutes(-$LogAgeMinutes)
    if ($Completed) { Set-Content -LiteralPath (Join-Path $dir 'workflow-completed') -Value 'done' }
    return $dir
}

function New-ForeignLock {
    param([string]$Job, [string]$Build)

    $created = New-SonarLockFile -LockDirectory $script:lockDir -Job $Job -Build $Build
    if (-not $created) { throw "The test could not create the foreign lock for $Job#$Build." }
}

function Get-LockStateForTest {
    Get-SonarLockState -LockDirectory $script:lockDir -JenkinsHome $script:jenkins `
        -Job 'OVA-Nequi-Integration' -Build '7' -WindowMinutes 15
}

function Get-StoredLock {
    Get-Content -LiteralPath (Get-SonarLockPath -LockDirectory $script:lockDir) -Raw | ConvertFrom-Json
}

function Wait-LockForTest {
    param([int]$WaitMinutes = 0, [int]$SleepSeconds = 1)

    Wait-SonarLock -LockDirectory $script:lockDir -JenkinsHome $script:jenkins `
        -Job 'OVA-Nequi-Integration' -Build '7' -WaitMinutes $WaitMinutes -SleepSeconds $SleepSeconds `
        -WindowMinutes 15
}

Describe 'SonarQube lock state' {
    BeforeEach {
        $script:lockDir = Join-Path $TestDrive 'lock'
        $script:jenkins = Join-Path $TestDrive 'jenkins'
        # TestDrive survives between cases, so every case starts without any lock.
        if (Test-Path -LiteralPath $script:lockDir) { Remove-Item -LiteralPath $script:lockDir -Recurse -Force }
        New-Item -ItemType Directory -Path $script:lockDir -Force | Out-Null
    }

    It 'reports a free lock when nobody holds it' {
        (Get-LockStateForTest).Status | Should Be 'Free'
    }

    It 'acquires the lock for the current build and records who holds it' {
        $state = Wait-LockForTest

        $state.Status | Should Be 'Mine'
        (Get-LockStateForTest).Status | Should Be 'Mine'
        $lock = Get-StoredLock
        $lock.job | Should Be 'OVA-Nequi-Integration'
        $lock.build | Should Be '7'
    }

    It 'reports a lock held by another running build' {
        $null = New-FakeJenkinsBuild -Job 'OVA-Nequi-Pipeline' -Build '21'
        New-ForeignLock -Job 'OVA-Nequi-Pipeline' -Build '21'

        $state = Get-LockStateForTest
        $state.Status | Should Be 'Held'
        $state.Holder | Should Be 'OVA-Nequi-Pipeline#21'
    }

    It 'reports as stale the lock of a build that already finished' {
        $null = New-FakeJenkinsBuild -Job 'OVA-Nequi-Pipeline' -Build '20' -Completed
        New-ForeignLock -Job 'OVA-Nequi-Pipeline' -Build '20'

        (Get-LockStateForTest).Status | Should Be 'Stale'
    }

    It 'reports as stale the lock of a build whose log stopped being written' {
        $null = New-FakeJenkinsBuild -Job 'OVA-Nequi-Pipeline' -Build '19' -LogAgeMinutes 60
        New-ForeignLock -Job 'OVA-Nequi-Pipeline' -Build '19'

        (Get-LockStateForTest).Status | Should Be 'Stale'
    }

    It 'reports as stale the lock of a build unknown to Jenkins' {
        New-ForeignLock -Job 'OVA-Nequi-Pipeline' -Build '18'

        (Get-LockStateForTest).Status | Should Be 'Stale'
    }

    It 'treats a lock without Jenkins identity as held while the file is recent' {
        Set-Content -LiteralPath (Get-SonarLockPath -LockDirectory $script:lockDir) -Value '{"job":"","build":""}' -Encoding UTF8

        $state = Get-LockStateForTest
        $state.Status | Should Be 'Held'
        $state.Holder | Should Be 'another process'
    }

    It 'treats a lock without Jenkins identity as stale when the file is old' {
        $path = Get-SonarLockPath -LockDirectory $script:lockDir
        Set-Content -LiteralPath $path -Value '{"job":"","build":""}' -Encoding UTF8
        (Get-Item -LiteralPath $path).LastWriteTime = (Get-Date).AddHours(-2)

        (Get-LockStateForTest).Status | Should Be 'Stale'
    }

    It 'never releases a lock that belongs to another running build' {
        $null = New-FakeJenkinsBuild -Job 'OVA-Nequi-Pipeline' -Build '17'
        New-ForeignLock -Job 'OVA-Nequi-Pipeline' -Build '17'

        $released = Exit-SonarLock -LockDirectory $script:lockDir -JenkinsHome $script:jenkins `
            -Job 'OVA-Nequi-Integration' -Build '7' -WindowMinutes 15

        $released | Should Be $false
        (Get-LockStateForTest).Status | Should Be 'Held'
    }
}

# Pester 3.4 keeps mocks registered inside an It alive for the rest of the Describe, so the
# case that replaces Start-Sleep comes last.
Describe 'SonarQube lock wait' {
    BeforeEach {
        $script:lockDir = Join-Path $TestDrive 'lock'
        $script:jenkins = Join-Path $TestDrive 'jenkins'
        # TestDrive survives between cases, so every case starts without any lock.
        if (Test-Path -LiteralPath $script:lockDir) { Remove-Item -LiteralPath $script:lockDir -Recurse -Force }
        New-Item -ItemType Directory -Path $script:lockDir -Force | Out-Null
        Mock Start-Sleep {}
    }

    It 'returns without waiting when the current build already holds the lock' {
        $null = Wait-LockForTest

        (Wait-LockForTest).Status | Should Be 'Mine'
        Assert-MockCalled Start-Sleep -Times 0 -Exactly -Scope It
    }

    It 'takes over a lock left by a build that is no longer running' {
        $null = New-FakeJenkinsBuild -Job 'OVA-Nequi-Pipeline' -Build '16' -Completed
        New-ForeignLock -Job 'OVA-Nequi-Pipeline' -Build '16'

        (Wait-LockForTest).Status | Should Be 'Mine'
        Assert-MockCalled Start-Sleep -Times 0 -Exactly -Scope It
    }

    It 'blocks without taking the lock when the holder never releases it' {
        $null = New-FakeJenkinsBuild -Job 'OVA-Nequi-Pipeline' -Build '15'
        New-ForeignLock -Job 'OVA-Nequi-Pipeline' -Build '15'

        { Wait-LockForTest } | Should Throw 'in use by OVA-Nequi-Pipeline#15'
        (Get-StoredLock).build | Should Be '15'
        Assert-MockCalled Start-Sleep -Times 0 -Exactly -Scope It
    }

    It 'waits for the holder, marks itself as waiting and takes the lock once released' {
        $script:holderDir = New-FakeJenkinsBuild -Job 'OVA-Nequi-Pipeline' -Build '14'
        New-ForeignLock -Job 'OVA-Nequi-Pipeline' -Build '14'
        $script:marker = Get-SonarWaitMarkerPath -LockDirectory $script:lockDir -Job 'OVA-Nequi-Integration' -Build '7'
        $script:markerSeenWhileWaiting = $false
        Mock Start-Sleep {
            $script:markerSeenWhileWaiting = Test-Path -LiteralPath $script:marker
            Set-Content -LiteralPath (Join-Path $script:holderDir 'workflow-completed') -Value 'done'
        }

        $state = Wait-LockForTest -WaitMinutes 5

        $state.Status | Should Be 'Mine'
        $script:markerSeenWhileWaiting | Should Be $true
        Test-Path -LiteralPath $script:marker | Should Be $false
        Assert-MockCalled Start-Sleep -Times 1 -Exactly -Scope It
    }
}
