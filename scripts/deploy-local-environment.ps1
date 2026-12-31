[CmdletBinding()]
param(
    [ValidateSet('Integration', 'Laboratory', 'main')]
    [string]$Branch,

    [ValidatePattern('^[0-9a-f]{40}$')]
    [string]$CommitSha
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'environment-ports.ps1')

# Nombre de contenedor -> rama/ambiente. Incluye los contenedores que crea
# docker-compose.yml (profiles) para que la regla de un solo ambiente los cuente.
$containerBranches = [ordered]@{
    'ova-nequi-app' = 'main'
    'ova-nequi-integration' = 'Integration'
    'ova-nequi-laboratory' = 'Laboratory'
    'ova-nequi-compose-main' = 'main'
    'ova-nequi-compose-integration' = 'Integration'
    'ova-nequi-compose-laboratory' = 'Laboratory'
}

function Get-ContainerPort {
    param([string]$ContainerName)

    if (-not $containerBranches.Contains($ContainerName)) {
        throw "Unknown application container: $ContainerName."
    }
    return $EnvironmentPorts[$containerBranches[$ContainerName]]
}

function Get-PortListeners {
    param([int]$Port)

    # Windows conserva Get-NetTCPConnection (así lo mockean los tests Pester);
    # en Linux ese cmdlet no existe y se usa ss, que es su equivalente.
    if (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue) {
        return @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
    }
    return @(& ss -Hltn "sport = :$Port" 2>$null | Where-Object { $_ -match 'LISTEN' })
}

function Assert-PortAvailable {
    param([int]$Port, [string]$BranchName)

    # Windows puede tardar un momento en liberar el puerto tras parar el
    # contenedor anterior; se reintenta antes de rendirse.
    for ($attempt = 1; $attempt -le 5; $attempt++) {
        $listeners = @(Get-PortListeners -Port $Port)
        if ($listeners.Count -eq 0) {
            return
        }
        Start-Sleep -Seconds 1
    }
    throw "Port $Port for $BranchName is already in use by another process; stop it before deploying."
}

function Invoke-DockerCommand {
    param([string[]]$Arguments)

    # 'docker' y 'git' resuelven en Windows (PATHEXT) y en Linux sin sufijo.
    $output = & docker @Arguments 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "Docker command failed ($($Arguments[0])): $($output -join ' ')"
    }
    return $output
}

function Get-LocalContainers {
    $names = @(Invoke-DockerCommand @('ps', '-a', '--format', '{{.Names}}'))
    $result = @{}
    foreach ($name in $containerBranches.Keys) {
        if ($names -ccontains $name) {
            $details = @(Invoke-DockerCommand @('inspect', '--format', '{{.Id}}|{{.Config.Image}}|{{.State.Running}}', $name))
            if ($details.Count -ne 1 -or $details[0] -notmatch '^([0-9a-f]{64})\|(ova-nequi:[^|]+)\|(true|false)$') {
                throw "Container $name has an unexpected image or state; deployment is blocked."
            }
            $result[$name] = @{ Id = $Matches[1]; Image = $Matches[2]; Running = $Matches[3] -eq 'true' }
        }
    }
    return $result
}

function Assert-CurrentCommit {
    param([string]$BranchName, [string]$Sha)

    $previousPrompt = $env:GIT_TERMINAL_PROMPT
    try {
        $env:GIT_TERMINAL_PROMPT = '0'
        $result = & git ls-remote --heads origin "refs/heads/$BranchName" 2>&1
        if ($LASTEXITCODE -ne 0) {
            throw "Could not check the current remote branch: $($result -join ' ')"
        }
        $expected = "$Sha`trefs/heads/$BranchName"
        if (@($result).Count -ne 1 -or @($result)[0] -cne $expected) {
            throw "Commit $Sha is no longer the current head of $BranchName; deployment is blocked."
        }
    }
    finally {
        $env:GIT_TERMINAL_PROMPT = $previousPrompt
    }
}

function Wait-LocalApplication {
    param(
        [string]$ContainerName,
        [int]$Port
    )

    $deadline = (Get-Date).AddMinutes(1)
    do {
        $state = @(Invoke-DockerCommand @('inspect', '--format', '{{.State.Running}}', $ContainerName))
        if ($state.Count -ne 1 -or $state[0] -cne 'true') {
            throw "Container $ContainerName is not running."
        }
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/login" -UseBasicParsing -TimeoutSec 5
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300) {
                return
            }
            Write-Host "Application returned HTTP $($response.StatusCode); waiting."
        }
        catch {
            Write-Host "Application is not ready yet: $($_.Exception.Message)"
        }
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $deadline)
    throw "Application in $ContainerName did not become ready."
}

function Invoke-LocalDeployment {
    param(
        [Parameter(Mandatory = $true)]
        [ValidateSet('Integration', 'Laboratory', 'main')]
        [string]$BranchName,

        [Parameter(Mandatory = $true)]
        [ValidatePattern('^[0-9a-f]{40}$')]
        [string]$Sha
    )

    $containerNames = @{
        Integration = 'ova-nequi-integration'
        Laboratory = 'ova-nequi-laboratory'
        main = 'ova-nequi-app'
    }
    $target = $containerNames[$BranchName]
    $backup = "$target-deploy-backup"
    $image = "ova-nequi:$($BranchName.ToLowerInvariant())-$Sha"
    $attempt = [guid]::NewGuid().ToString()
    $mutex = New-Object System.Threading.Mutex($false, 'Global\OvaNequiLocalDeployment')
    $locked = $false
    $previous = $null
    $backupMade = $false
    $switchStarted = $false

    try {
        try {
            $locked = $mutex.WaitOne([TimeSpan]::FromMinutes(30))
        }
        catch [System.Threading.AbandonedMutexException] {
            $locked = $true
            throw 'A previous deployment was interrupted; inspect the containers before retrying.'
        }
        if (-not $locked) {
            throw 'Timed out waiting for another local deployment.'
        }

        Assert-CurrentCommit -BranchName $BranchName -Sha $Sha
        $null = Invoke-DockerCommand @('image', 'inspect', '--format', '{{.Id}}', $image)
        $allNames = @(Invoke-DockerCommand @('ps', '-a', '--format', '{{.Names}}'))
        foreach ($name in $containerNames.Values) {
            if ($allNames -ccontains "$name-deploy-backup") {
                throw "Backup container $name-deploy-backup already exists; inspect it before deploying."
            }
        }
        $containers = Get-LocalContainers
        $running = @($containers.Keys | Where-Object { $containers[$_].Running })
        if ($running.Count -gt 1) {
            throw 'More than one OVA application environment is running; deployment is blocked.'
        }
        if ($running.Count -eq 1) {
            $previous = $running[0]
        }

        $switchStarted = $true
        if ($previous) {
            $null = Invoke-DockerCommand @('stop', $previous)
        }
        if ($containers.ContainsKey($target)) {
            $null = Invoke-DockerCommand @('rename', $target, $backup)
            $backupMade = $true
        }
        $port = $EnvironmentPorts[$BranchName]
        Assert-PortAvailable -Port $port -BranchName $BranchName
        $null = Invoke-DockerCommand @(
            'run', '--detach', '--name', $target,
            '--publish', "$($port):80", '--restart', 'unless-stopped',
            '--label', "ova-nequi.deploy-attempt=$attempt", $image
        )
        Wait-LocalApplication -ContainerName $target -Port $port

        # Verificación explícita posterior al despliegue: fuera de main, producción
        # (ova-nequi-app) debe quedar detenida. Se valida ANTES de eliminar el backup
        # para que un fallo permita restaurar el entorno anterior por completo.
        if ($BranchName -ne 'main') {
            $appNames = @(Invoke-DockerCommand @('ps', '-a', '--format', '{{.Names}}'))
            if ($appNames -ccontains 'ova-nequi-app') {
                $appState = @(Invoke-DockerCommand @('inspect', '--format', '{{.State.Running}}', 'ova-nequi-app'))
                if ($appState.Count -eq 1 -and $appState[0] -ceq 'true') {
                    throw 'ova-nequi-app is running after deploying a non-main branch; production must remain stopped.'
                }
            }
            Write-Host 'Verified ova-nequi-app is not running; production stays stopped for non-main branches.'
        }

        if ($backupMade) {
            $null = Invoke-DockerCommand @('rm', $backup)
            $backupMade = $false
        }

        Write-Host "Deployed $BranchName at commit $Sha."
    }
    catch {
        $originalError = $_.Exception.Message
        if ($switchStarted) {
            $rollbackErrors = @()
            try {
                $names = @(Invoke-DockerCommand @('ps', '-a', '--format', '{{.Names}}'))
                if ($names -ccontains $target) {
                    $label = @(Invoke-DockerCommand @('inspect', '--format', '{{index .Config.Labels "ova-nequi.deploy-attempt"}}', $target))
                    if ($label.Count -eq 1 -and $label[0] -ceq $attempt) {
                        $null = Invoke-DockerCommand @('rm', '--force', $target)
                    }
                    elseif ($backupMade) {
                        throw "Container $target is not owned by this deployment; refusing to remove it."
                    }
                }
            }
            catch { $rollbackErrors += "Removing the failed container: $($_.Exception.Message)" }
            if ($containers.ContainsKey($target)) {
                try {
                    $names = @(Invoke-DockerCommand @('ps', '-a', '--format', '{{.Names}}'))
                    if ($names -ccontains $backup) {
                        $backupId = @(Invoke-DockerCommand @('inspect', '--format', '{{.Id}}', $backup))
                        if ($backupId.Count -ne 1 -or $backupId[0] -cne $containers[$target].Id) {
                            throw "Backup $backup does not match the original container."
                        }
                        if ($names -ccontains $target) {
                            throw "Container $target is occupied; cannot restore the backup."
                        }
                        $null = Invoke-DockerCommand @('rename', $backup, $target)
                    }
                    else {
                        if ($names -cnotcontains $target) {
                            throw "Original container $target and its backup are missing."
                        }
                        $targetId = @(Invoke-DockerCommand @('inspect', '--format', '{{.Id}}', $target))
                        if ($targetId.Count -ne 1 -or $targetId[0] -cne $containers[$target].Id) {
                            throw "Container $target does not match the original container."
                        }
                    }
                }
                catch { $rollbackErrors += "Restoring $target`: $($_.Exception.Message)" }
            }
            if ($previous) {
                try {
                    $previousId = @(Invoke-DockerCommand @('inspect', '--format', '{{.Id}}', $previous))
                    if ($previousId.Count -ne 1 -or $previousId[0] -cne $containers[$previous].Id) {
                        throw "Container $previous does not match the previously running container."
                    }
                    $null = Invoke-DockerCommand @('start', $previous)
                    Wait-LocalApplication -ContainerName $previous -Port (Get-ContainerPort $previous)
                }
                catch { $rollbackErrors += "Restarting $previous`: $($_.Exception.Message)" }
            }
            if ($rollbackErrors.Count -gt 0) {
                throw "$originalError Rollback also failed: $($rollbackErrors -join '; ')"
            }
            Write-Host 'The previous container state was restored.'
        }
        throw $originalError
    }
    finally {
        if ($locked) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }
}

if ($MyInvocation.InvocationName -ne '.') {
    if (-not $Branch -or -not $CommitSha) {
        throw 'Branch and CommitSha are required.'
    }
    Invoke-LocalDeployment -BranchName $Branch -Sha $CommitSha
}
