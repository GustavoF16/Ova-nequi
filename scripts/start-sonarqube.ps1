# Ensures the local SonarQube service is running before the pipeline uses it.
#
# Jenkins owns the SonarQube lifecycle to save memory on the development laptop: the
# service runs only while the pipeline needs it. This script first takes the shared
# SonarQube lock (see sonarqube-lock.ps1), so two independent Jenkins jobs never use the
# service at the same time. It then starts the existing sonarqube-db and sonarqube
# containers when they are stopped and waits (bounded) until SonarQube reports UP. It
# never creates or removes containers, images or volumes. The check does not depend on
# the lifecycle state file, so every pipeline run recovers the service from whatever
# state the previous run left behind.
[CmdletBinding()]
param(
    [string]$StateFile = '',

    [ValidateNotNullOrEmpty()]
    [string]$ServerUrl = 'http://localhost:9000',

    [ValidateRange(1, 60)]
    [int]$TimeoutMinutes = 15,

    [ValidateRange(5, 120)]
    [int]$PollSeconds = 15,

    [ValidateNotNullOrEmpty()]
    [string]$JenkinsHome = 'C:\ProgramData\Jenkins\.jenkins',

    # Directory shared by every Jenkins job for the SonarQube lock; empty means <JenkinsHome>\ova-nequi.
    [string]$LockDirectory = '',

    # Bounded wait for another build that is using SonarQube.
    [ValidateRange(0, 60)]
    [int]$LockWaitMinutes = 15,

    [ValidateRange(5, 120)]
    [int]$LockPollSeconds = 15,

    [ValidateRange(1, 240)]
    [int]$LockWindowMinutes = 15
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'sonarqube-lock.ps1')

function Invoke-DockerCommand {
    param([string[]]$Arguments)

    $output = & docker.exe @Arguments 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "Docker command failed ($($Arguments[0])): $($output -join ' ')"
    }
    return $output
}

function Test-SonarQubeReady {
    param([string]$Uri)

    $statusUri = "$($Uri.TrimEnd('/'))/api/system/status"
    try {
        $response = Invoke-RestMethod -Uri $statusUri -TimeoutSec 15
    }
    catch {
        return $false
    }
    return ($response.status -ceq 'UP')
}

function Write-SonarState {
    param(
        [string]$Path,
        [string]$Estado,
        [string[]]$Contenedores = @(),
        [string]$Detalle = ''
    )

    [ordered]@{
        estado       = $Estado
        contenedores = @($Contenedores)
        job          = [string]$env:JOB_NAME
        build        = [string]$env:BUILD_NUMBER
        fecha        = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
        detalle      = $Detalle
    } | ConvertTo-Json -Depth 5 | Set-Content -Path $Path -Encoding UTF8
}

function Invoke-SonarStart {
    param(
        [string]$Path,
        [string]$Uri,
        [int]$Timeout,
        [int]$SleepSeconds,
        [string]$JenkinsHome,
        [string]$LockDirectory,
        [int]$LockWaitMinutes,
        [int]$LockPollSeconds,
        [int]$LockWindowMinutes
    )

    $job = [string]$env:JOB_NAME
    $build = [string]$env:BUILD_NUMBER

    # Nothing touches SonarQube before this build holds the lock.
    $null = Wait-SonarLock -LockDirectory $LockDirectory -JenkinsHome $JenkinsHome -Job $job `
        -Build $build -WaitMinutes $LockWaitMinutes -SleepSeconds $LockPollSeconds `
        -WindowMinutes $LockWindowMinutes

    try {
        # The database always starts first so SonarQube finds it ready.
        $expected = @('sonarqube-db', 'sonarqube')
        $known = @(Invoke-DockerCommand @('ps', '-a', '--format', '{{.Names}}'))
        foreach ($name in $expected) {
            if ($known -cnotcontains $name) {
                throw "Container $name does not exist. The pipeline never creates SonarQube containers, images or volumes; create it manually and run the pipeline again."
            }
        }

        $toStart = @()
        foreach ($name in $expected) {
            $state = @(Invoke-DockerCommand @('inspect', '--format', '{{.State.Running}}', $name))
            if ($state.Count -ne 1 -or $state[0] -cne 'true') { $toStart += $name }
        }

        if ($toStart.Count -gt 0) {
            Write-SonarState -Path $Path -Estado 'iniciando' -Contenedores $toStart `
                -Detalle "containers stopped when the pipeline started: $($toStart -join ', ')"
            foreach ($name in $toStart) {
                Write-Host "Starting $name (existing container; images and volumes are preserved)..."
                $null = Invoke-DockerCommand @('start', $name)
            }
        }

        $deadline = (Get-Date).AddMinutes($Timeout)
        $ready = $false
        while ($true) {
            if (Test-SonarQubeReady -Uri $Uri) {
                $ready = $true
                break
            }
            if ((Get-Date) -ge $deadline) { break }
            Write-Host "Waiting for SonarQube to become ready at $Uri..."
            Start-Sleep -Seconds $SleepSeconds
        }

        if (-not $ready) {
            Write-SonarState -Path $Path -Estado 'error' -Contenedores $expected `
                -Detalle "SonarQube did not report UP within $Timeout minutes."
            throw "SonarQube did not become ready within $Timeout minutes. The next pipeline run will try to start it again (manual recovery: docker start sonarqube-db sonarqube)."
        }

        $detalle = 'SonarQube was already running.'
        if ($toStart.Count -gt 0) {
            $detalle = "Containers started: $($toStart -join ', ')."
        }
        Write-SonarState -Path $Path -Estado 'iniciado' -Contenedores $expected -Detalle $detalle
        Write-Host "SonarQube is ready at $Uri."
    }
    catch {
        # Never keep other jobs waiting because this build could not use SonarQube.
        $null = Exit-SonarLock -LockDirectory $LockDirectory -JenkinsHome $JenkinsHome -Job $job `
            -Build $build -WindowMinutes $LockWindowMinutes
        throw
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
    Invoke-SonarStart -Path $stateFile -Uri $ServerUrl -Timeout $TimeoutMinutes -SleepSeconds $PollSeconds `
        -JenkinsHome $JenkinsHome -LockDirectory $lockDirectory -LockWaitMinutes $LockWaitMinutes `
        -LockPollSeconds $LockPollSeconds -LockWindowMinutes $LockWindowMinutes
}
