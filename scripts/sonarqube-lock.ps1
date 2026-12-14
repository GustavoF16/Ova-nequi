# Shared SonarQube lock for the OVA Nequi pipeline scripts.
#
# Jenkins can run two jobs at the same time. Only one build may use the local SonarQube
# service at any moment: start it, analyse, export the reports and stop it. The lock is a
# small file in a directory shared by every job, so independent jobs coordinate even though
# each script runs in its own process. The lock records which Jenkins build holds it. A lock
# whose build is no longer running is stale and can be taken over, so a crashed build never
# blocks the next one. Nothing here creates, removes or changes containers, images or volumes.

function Get-SonarLockPath {
    param([string]$LockDirectory)

    Join-Path $LockDirectory 'sonarqube-lock.json'
}

function Get-SonarWaitMarkerPath {
    param([string]$LockDirectory, [string]$Job, [string]$Build)

    $safeJob = ($Job -replace '[^A-Za-z0-9_.-]', '_')
    $safeBuild = ($Build -replace '[^A-Za-z0-9_.-]', '_')
    Join-Path $LockDirectory "sonarqube-lock.waiting.$safeJob.$safeBuild.json"
}

function Test-SonarBuildRunning {
    param(
        [string]$JenkinsHome,
        [string]$Job,
        [string]$Build,
        [int]$WindowMinutes
    )

    # Returns $true or $false, or $null when Jenkins cannot answer (for example a manual run).
    if ([string]::IsNullOrWhiteSpace($Job) -or [string]::IsNullOrWhiteSpace($Build)) { return $null }
    if ([string]::IsNullOrWhiteSpace($JenkinsHome)) { return $null }
    $buildDir = Join-Path (Join-Path (Join-Path $JenkinsHome 'jobs') $Job) 'builds'
    $buildDir = Join-Path $buildDir $Build
    if (-not (Test-Path -LiteralPath $buildDir -PathType Container)) { return $false }
    if (Test-Path -LiteralPath (Join-Path $buildDir 'workflow-completed')) { return $false }
    $logPath = Join-Path $buildDir 'log'
    if (-not (Test-Path -LiteralPath $logPath -PathType Leaf)) { return $true }
    $age = (Get-Date) - (Get-Item -LiteralPath $logPath).LastWriteTime
    return ($age.TotalMinutes -le $WindowMinutes)
}

function Get-SonarLockState {
    param(
        [string]$LockDirectory,
        [string]$JenkinsHome,
        [string]$Job,
        [string]$Build,
        [int]$WindowMinutes
    )

    # Status: Free (nobody), Mine (this build), Held (a running holder) or Stale (dead holder).
    $path = Get-SonarLockPath -LockDirectory $LockDirectory
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        return [PSCustomObject]@{ Status = 'Free'; Holder = ''; Path = $path }
    }

    $holderJob = ''
    $holderBuild = ''
    $readable = $false
    try {
        $lock = Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
        $holderJob = [string]$lock.job
        $holderBuild = [string]$lock.build
        $readable = $true
    }
    catch {
        $readable = $false
    }

    $hasIdentity = -not ([string]::IsNullOrWhiteSpace($Job) -or [string]::IsNullOrWhiteSpace($Build))
    if ($readable -and $hasIdentity -and $holderJob -ceq $Job -and $holderBuild -ceq $Build) {
        return [PSCustomObject]@{ Status = 'Mine'; Holder = "$holderJob#$holderBuild"; Path = $path }
    }

    $holder = 'another process'
    if (-not [string]::IsNullOrWhiteSpace($holderJob)) { $holder = "$holderJob#$holderBuild" }
    $running = Test-SonarBuildRunning -JenkinsHome $JenkinsHome -Job $holderJob -Build $holderBuild -WindowMinutes $WindowMinutes
    if ($null -eq $running) {
        # Manual run or unreadable lock: the age of the lock file decides.
        $running = ((Get-Date) - (Get-Item -LiteralPath $path).LastWriteTime).TotalMinutes -le $WindowMinutes
    }
    if ($running) {
        return [PSCustomObject]@{ Status = 'Held'; Holder = $holder; Path = $path }
    }
    return [PSCustomObject]@{ Status = 'Stale'; Holder = $holder; Path = $path }
}

function New-SonarLockFile {
    param([string]$LockDirectory, [string]$Job, [string]$Build)

    # CreateNew is atomic: when several builds try at once, exactly one of them wins.
    $path = Get-SonarLockPath -LockDirectory $LockDirectory
    $json = [ordered]@{
        job       = $Job
        build     = $Build
        adquirido = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
        proposito = 'Ciclo SonarQube de la pipeline: inicio, analisis, exportacion y apagado.'
    } | ConvertTo-Json
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $stream = $null
    $created = $false
    try {
        # Three-argument overload: the four-argument one needs an assembly that
        # Windows PowerShell 5.1 does not load by default.
        $stream = [System.IO.File]::Open($path, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write)
        $created = $true
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Close()
        return $true
    }
    catch [System.IO.IOException] {
        if ($stream) { $stream.Close() }
        if ($created) {
            # Never leave an empty lock behind: other builds could not tell who holds it.
            Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
        }
        return $false
    }
}

function Wait-SonarLock {
    param(
        [string]$LockDirectory,
        [string]$JenkinsHome,
        [string]$Job,
        [string]$Build,
        [int]$WaitMinutes,
        [int]$SleepSeconds,
        [int]$WindowMinutes
    )

    # Acquires the lock for this build, waiting at most WaitMinutes for a running holder.
    if ([string]::IsNullOrWhiteSpace($LockDirectory)) {
        throw 'The SonarQube lock directory is required.'
    }
    if (-not (Test-Path -LiteralPath $LockDirectory -PathType Container)) {
        New-Item -ItemType Directory -Path $LockDirectory -Force | Out-Null
    }
    $deadline = (Get-Date).AddMinutes($WaitMinutes)
    $marker = $null
    try {
        while ($true) {
            $state = Get-SonarLockState -LockDirectory $LockDirectory -JenkinsHome $JenkinsHome `
                -Job $Job -Build $Build -WindowMinutes $WindowMinutes
            if ($state.Status -eq 'Mine') { return $state }
            if ($state.Status -in @('Free', 'Stale')) {
                if ($state.Status -eq 'Stale') {
                    Write-Host "Taking over the SonarQube lock left by $($state.Holder), which is no longer running."
                    Remove-Item -LiteralPath $state.Path -Force -ErrorAction SilentlyContinue
                }
                if (New-SonarLockFile -LockDirectory $LockDirectory -Job $Job -Build $Build) {
                    Write-Host "SonarQube lock acquired by $Job#$Build."
                    return (Get-SonarLockState -LockDirectory $LockDirectory -JenkinsHome $JenkinsHome `
                        -Job $Job -Build $Build -WindowMinutes $WindowMinutes)
                }
                # Another waiting build won the lock a moment ago: refresh and keep waiting.
                $state = Get-SonarLockState -LockDirectory $LockDirectory -JenkinsHome $JenkinsHome `
                    -Job $Job -Build $Build -WindowMinutes $WindowMinutes
                if ($state.Status -eq 'Mine') { return $state }
            }
            if ((Get-Date) -ge $deadline) {
                throw "SonarQube is in use by $($state.Holder); its lock was not released within $WaitMinutes minute(s)."
            }
            if ($null -eq $marker -and -not [string]::IsNullOrWhiteSpace($Job)) {
                # Tells other builds that this one is only waiting and is not using SonarQube.
                $marker = Get-SonarWaitMarkerPath -LockDirectory $LockDirectory -Job $Job -Build $Build
                Set-Content -LiteralPath $marker -Value "$Job#$Build" -Encoding UTF8
            }
            Write-Host "Waiting for the SonarQube lock held by $($state.Holder)..."
            Start-Sleep -Seconds $SleepSeconds
        }
    }
    finally {
        if ($marker -and (Test-Path -LiteralPath $marker -PathType Leaf)) {
            Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
        }
    }
}

function Exit-SonarLock {
    param(
        [string]$LockDirectory,
        [string]$JenkinsHome,
        [string]$Job,
        [string]$Build,
        [int]$WindowMinutes
    )

    # Releases the lock only when it belongs to this build; another build's lock is never removed.
    $state = Get-SonarLockState -LockDirectory $LockDirectory -JenkinsHome $JenkinsHome `
        -Job $Job -Build $Build -WindowMinutes $WindowMinutes
    if ($state.Status -ne 'Mine') { return $false }
    Remove-Item -LiteralPath $state.Path -Force -ErrorAction SilentlyContinue
    Write-Host "SonarQube lock released by $Job#$Build."
    return $true
}

function Test-SonarLockWaiting {
    param([string]$LockDirectory, [string]$Job, [string]$Build)

    $marker = Get-SonarWaitMarkerPath -LockDirectory $LockDirectory -Job $Job -Build $Build
    return (Test-Path -LiteralPath $marker -PathType Leaf)
}
