[CmdletBinding()]
param(
    [ValidateNotNullOrEmpty()]
    [string]$ReportsRoot = 'C:\Users\forer\Documents\Politecnico Gran Colombiano Gustavo Forero\OVA NEQUI\SonarQube-Reportes',

    [string]$StateFile = '',

    [string]$Branch = [string]$env:OVA_BRANCH,

    [string]$CommitSha = [string]$env:GIT_COMMIT,

    [ValidateNotNullOrEmpty()]
    [string]$JenkinsHome = 'C:\ProgramData\Jenkins\.jenkins',

    # Directory shared by every Jenkins job for the SonarQube lock; empty means <JenkinsHome>\ova-nequi.
    [string]$LockDirectory = '',

    [ValidateRange(1, 60)]
    [int]$BusyWaitMinutes = 10,

    [ValidateRange(5, 120)]
    [int]$PollSeconds = 30,

    [ValidateRange(1, 240)]
    [int]$ActiveWindowMinutes = 15,

    # End-of-pipeline cleanup: skips the export verification and never waits for other builds.
    [switch]$FinalStop
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'sonarqube-lock.ps1')

function Test-ExportCompleted {
    param(
        [string]$Root,
        [string]$BranchName,
        [string]$Sha
    )

    $pointerPath = Join-Path $Root 'ultimo-manifiesto.json'
    if (-not (Test-Path -LiteralPath $pointerPath -PathType Leaf)) {
        throw "No SonarQube export pointer found at $pointerPath; SonarQube will not be stopped."
    }
    $pointer = Get-Content -LiteralPath $pointerPath -Raw | ConvertFrom-Json
    if ($pointer.rama -cne $BranchName -or $pointer.commit -cne $Sha) {
        throw "The last SonarQube export belongs to $($pointer.rama)@$($pointer.commit), not $BranchName@$Sha; SonarQube will not be stopped."
    }
    if ($pointer.estado -cne 'completado') {
        throw "The last SonarQube export is not completed (estado: $($pointer.estado)); SonarQube will not be stopped."
    }
    if ([string]::IsNullOrWhiteSpace([string]$pointer.carpeta) -or $pointer.carpeta -notmatch '^[A-Za-z0-9_\-]+$') {
        throw 'The SonarQube export pointer has an invalid folder name; SonarQube will not be stopped.'
    }

    $runFolder = Join-Path $Root ([string]$pointer.carpeta)
    $manifestPath = Join-Path $runFolder ([string]$pointer.manifiesto)
    if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
        throw "The SonarQube export manifest is missing at $manifestPath; SonarQube will not be stopped."
    }
    $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    if ($manifest.rama -cne $BranchName -or $manifest.commit -cne $Sha -or $manifest.estado -cne 'completado') {
        throw 'The SonarQube export manifest does not match this build; SonarQube will not be stopped.'
    }
    foreach ($name in @('hallazgos.json', 'metricas.json')) {
        $file = Get-Item -LiteralPath (Join-Path $runFolder $name) -ErrorAction SilentlyContinue
        if ($null -eq $file -or $file.Length -le 0) {
            throw "The SonarQube export report $name is missing or empty; SonarQube will not be stopped."
        }
    }
    Write-Host "Verified SonarQube export for $BranchName@$Sha at $runFolder."
    return $manifest
}

function Get-ActiveJenkinsBuilds {
    param(
        [string]$JenkinsHome,
        [string]$CurrentJob,
        [string]$CurrentBuild,
        [int]$WindowMinutes,
        [string]$LockDirectory = ''
    )

    $result = @()
    $jobsRoot = Join-Path $JenkinsHome 'jobs'
    if (-not (Test-Path -LiteralPath $jobsRoot -PathType Container)) {
        Write-Host "Jenkins jobs directory not found at $jobsRoot; treating SonarQube as unused."
        return $result
    }
    foreach ($jobDir in @(Get-ChildItem -LiteralPath $jobsRoot -Directory)) {
        $buildsRoot = Join-Path $jobDir.FullName 'builds'
        if (-not (Test-Path -LiteralPath $buildsRoot -PathType Container)) { continue }
        foreach ($buildDir in @(Get-ChildItem -LiteralPath $buildsRoot -Directory | Where-Object { $_.Name -match '^\d+$' })) {
            if ($jobDir.Name -ceq $CurrentJob -and $buildDir.Name -ceq $CurrentBuild) { continue }
            if (Test-Path -LiteralPath (Join-Path $buildDir.FullName 'workflow-completed')) { continue }
            $logPath = Join-Path $buildDir.FullName 'log'
            if (-not (Test-Path -LiteralPath $logPath -PathType Leaf)) { continue }
            $logAge = (Get-Date) - (Get-Item -LiteralPath $logPath).LastWriteTime
            if ($logAge.TotalMinutes -le $WindowMinutes) {
                # A build that is only waiting for the SonarQube lock is not using the service.
                if ($LockDirectory -and (Test-SonarLockWaiting -LockDirectory $LockDirectory -Job $jobDir.Name -Build $buildDir.Name)) { continue }
                $result += "$($jobDir.Name)#$($buildDir.Name)"
            }
        }
    }
    return $result
}

function Invoke-DockerCommand {
    param([string[]]$Arguments)

    $output = & docker.exe @Arguments 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "Docker command failed ($($Arguments[0])): $($output -join ' ')"
    }
    return $output
}

function Write-PauseState {
    param(
        [string]$Path,
        [string]$Estado,
        [string]$Rama,
        [string]$Sha,
        [string]$Manifest,
        [string[]]$Contenedores = @(),
        [string]$Detalle = ''
    )

    [ordered]@{
        estado        = $Estado
        rama          = $Rama
        commit        = $Sha
        manifest      = $Manifest
        contenedores  = @($Contenedores)
        job           = [string]$env:JOB_NAME
        build         = [string]$env:BUILD_NUMBER
        fecha         = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
        detalle       = $Detalle
    } | ConvertTo-Json -Depth 5 | Set-Content -Path $Path -Encoding UTF8
}

function Invoke-SonarPause {
    param(
        [string]$Root,
        [string]$Path,
        [string]$BranchName,
        [string]$Sha,
        [string]$JenkinsHome,
        [string]$LockDirectory = '',
        [int]$WaitMinutes,
        [int]$SleepSeconds,
        [int]$WindowMinutes,
        [switch]$FinalStop
    )

    if ([string]::IsNullOrWhiteSpace($BranchName) -or $BranchName -notin @('Integration', 'Laboratory', 'main') -or $Sha -notmatch '^[0-9a-f]{40}$') {
        throw 'Branch and CommitSha are required to pause SonarQube.'
    }

    $manifestLabel = "sonarqube export for $BranchName@$Sha"
    if ($FinalStop) {
        # The pipeline already ended: only make sure SonarQube stays off, without
        # requiring an export and without waiting for other builds.
        $WaitMinutes = 0
        $manifestLabel = "final cleanup for $BranchName@$Sha"
        Write-Host 'Final cleanup: SonarQube stays stopped unless another Jenkins build still needs it.'
    }
    else {
        $null = Test-ExportCompleted -Root $Root -BranchName $BranchName -Sha $Sha
    }

    $currentJob = [string]$env:JOB_NAME
    $currentBuild = [string]$env:BUILD_NUMBER

    # Only the build that holds the SonarQube lock may stop the service. When the lock belongs
    # to another running build, that build is using SonarQube and the service is left alone.
    try {
        $null = Wait-SonarLock -LockDirectory $LockDirectory -JenkinsHome $JenkinsHome -Job $currentJob `
            -Build $currentBuild -WaitMinutes 0 -SleepSeconds $SleepSeconds -WindowMinutes $WindowMinutes
    }
    catch {
        $holder = 'another build'
        try {
            $holder = (Get-SonarLockState -LockDirectory $LockDirectory -JenkinsHome $JenkinsHome `
                -Job $currentJob -Build $currentBuild -WindowMinutes $WindowMinutes).Holder
        }
        catch { $holder = 'another build' }
        Write-Warning "SonarQube is in use by $holder; it is left running because that build may be using it."
        Write-PauseState -Path $Path -Estado 'omitido' -Rama $BranchName -Sha $Sha `
            -Manifest $manifestLabel -Detalle "bloqueo de SonarQube en uso por $holder"
        return
    }

    try {
        # Builds that do not use the lock (for example a job with an older Jenkinsfile) may be
        # using SonarQube without holding it, so they are still respected here.
        $deadline = (Get-Date).AddMinutes($WaitMinutes)
        while ($true) {
            $active = @(Get-ActiveJenkinsBuilds -JenkinsHome $JenkinsHome -CurrentJob $currentJob `
                -CurrentBuild $currentBuild -WindowMinutes $WindowMinutes -LockDirectory $LockDirectory)
            if ($active.Count -eq 0) { break }
            if ((Get-Date) -ge $deadline) {
                Write-Warning "Other Jenkins builds are still active ($($active -join ', ')); skipping the SonarQube pause so the pipeline can continue without freeing memory."
                Write-PauseState -Path $Path -Estado 'omitido' -Rama $BranchName -Sha $Sha `
                    -Manifest $manifestLabel -Detalle "builds activos: $($active -join ', ')"
                return
            }
            Write-Host "Waiting for other Jenkins builds that may need SonarQube: $($active -join ', ')"
            Start-Sleep -Seconds $SleepSeconds
        }

        $names = @(Invoke-DockerCommand @('ps', '-a', '--format', '{{.Names}}'))
        $running = @()
        foreach ($name in @('sonarqube', 'sonarqube-db')) {
            if ($names -ccontains $name) {
                $state = @(Invoke-DockerCommand @('inspect', '--format', '{{.State.Running}}', $name))
                if ($state.Count -eq 1 -and $state[0] -ceq 'true') { $running += $name }
            }
        }
        if ($running.Count -eq 0) {
            Write-Host 'No running SonarQube containers; nothing to pause.'
            Write-PauseState -Path $Path -Estado 'nada-que-pausar' -Rama $BranchName -Sha $Sha `
                -Manifest $manifestLabel
            return
        }

        Write-PauseState -Path $Path -Estado 'pausando' -Rama $BranchName -Sha $Sha `
            -Manifest $manifestLabel -Contenedores $running
        Write-Host "Pause state recorded at $Path before stopping containers."

        try {
            foreach ($name in $running) {
                Write-Host "Stopping $name (containers, images and volumes are preserved)..."
                $null = Invoke-DockerCommand @('stop', '-t', '60', $name)
            }
            foreach ($name in $running) {
                $state = @(Invoke-DockerCommand @('inspect', '--format', '{{.State.Running}}', $name))
                if ($state.Count -ne 1 -or $state[0] -cne 'false') {
                    throw "Container $name did not stop."
                }
            }
        }
        catch {
            $original = $_.Exception.Message
            Write-PauseState -Path $Path -Estado 'error' -Rama $BranchName -Sha $Sha `
                -Manifest $manifestLabel -Contenedores $running -Detalle $original
            throw "$original The pause state was recorded at $Path so the services can be recovered."
        }

        $detalle = ''
        $finalMessage = "SonarQube paused: $($running -join ', '). Memory is available for the Docker build."
        if ($FinalStop) {
            $detalle = 'final cleanup after the pipeline'
            $finalMessage = "SonarQube stopped: $($running -join ', ')."
        }
        Write-PauseState -Path $Path -Estado 'pausado' -Rama $BranchName -Sha $Sha `
            -Manifest $manifestLabel -Contenedores $running -Detalle $detalle
        Write-Host $finalMessage
    }
    finally {
        # This build is done with SonarQube, so the next build may take its turn.
        try {
            $null = Exit-SonarLock -LockDirectory $LockDirectory -JenkinsHome $JenkinsHome -Job $currentJob `
                -Build $currentBuild -WindowMinutes $WindowMinutes
        }
        catch {
            Write-Warning "The SonarQube lock could not be released: $($_.Exception.Message)"
        }
    }
}

if ($MyInvocation.InvocationName -ne '.') {
    $stateFile = $StateFile
    if ([string]::IsNullOrWhiteSpace($stateFile)) {
        $workspace = [string]$env:WORKSPACE
        if ([string]::IsNullOrWhiteSpace($workspace)) { $workspace = [string]$env:TEMP }
        $stateFile = Join-Path $workspace 'sonarqube-pause-state.json'
    }
    $lockDirectory = $LockDirectory
    if ([string]::IsNullOrWhiteSpace($lockDirectory)) { $lockDirectory = Join-Path $JenkinsHome 'ova-nequi' }
    Invoke-SonarPause -Root $ReportsRoot -Path $stateFile -BranchName $Branch -Sha $CommitSha `
        -JenkinsHome $JenkinsHome -LockDirectory $lockDirectory -WaitMinutes $BusyWaitMinutes `
        -SleepSeconds $PollSeconds -WindowMinutes $ActiveWindowMinutes -FinalStop:$FinalStop
}
