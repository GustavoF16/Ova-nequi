. (Join-Path $PSScriptRoot 'deploy-local-environment.ps1')

$sha = '0123456789abcdef0123456789abcdef01234567'
$repoRoot = Split-Path $PSScriptRoot -Parent

Describe 'Exclusive local deployment' {
    BeforeEach {
        $script:fakeContainers = @{
            'ova-nequi-integration' = @{ Id = ('a' * 64); Image = 'ova-nequi:integration-old'; Running = $true; Label = '' }
            'ova-nequi-app' = @{ Id = ('b' * 64); Image = 'ova-nequi:latest'; Running = $false; Label = '' }
        }
        Mock Assert-CurrentCommit {}
        Mock Wait-LocalApplication {}
        Mock Get-NetTCPConnection {}
        Mock Start-Sleep {}
        Mock Invoke-DockerCommand {
            switch ($Arguments[0]) {
                'image' { return 'sha256:test' }
                'ps' { return @($script:fakeContainers.Keys) }
                'inspect' {
                    $container = $script:fakeContainers[$Arguments[-1]]
                    if ($Arguments[2] -eq '{{.Id}}|{{.Config.Image}}|{{.State.Running}}') {
                        return "$($container.Id)|$($container.Image)|$($container.Running.ToString().ToLowerInvariant())"
                    }
                    if ($Arguments[2] -eq '{{.Id}}') { return $container.Id }
                    if ($Arguments[2] -eq '{{.State.Running}}') { return $container.Running.ToString().ToLowerInvariant() }
                    return $container.Label
                }
                'stop' { $script:fakeContainers[$Arguments[1]].Running = $false }
                'start' { $script:fakeContainers[$Arguments[1]].Running = $true }
                'rename' {
                    $script:fakeContainers[$Arguments[2]] = $script:fakeContainers[$Arguments[1]]
                    $script:fakeContainers.Remove($Arguments[1])
                }
                'run' {
                    $script:lastRunArguments = $Arguments
                    $target = $Arguments[[array]::IndexOf($Arguments, '--name') + 1]
                    $label = $Arguments[[array]::IndexOf($Arguments, '--label') + 1]
                    $script:fakeContainers[$target] = @{
                        Id = ('c' * 64)
                        Image = $Arguments[-1]
                        Running = $true
                        Label = $label.Split('=')[1]
                    }
                    return 'new-container'
                }
                'rm' { $script:fakeContainers.Remove($Arguments[-1]) }
                default { throw "Unexpected Docker operation: $($Arguments -join ' ')" }
            }
        }
    }

    It 'publishes port 8082 for Integration' {
        Invoke-LocalDeployment -BranchName Integration -Sha $sha

        ($script:lastRunArguments -contains '8082:80') | Should Be $true
    }

    It 'publishes port 8083 for Laboratory' {
        Invoke-LocalDeployment -BranchName Laboratory -Sha $sha

        ($script:lastRunArguments -contains '8083:80') | Should Be $true
    }

    It 'publishes port 8080 for main' {
        Invoke-LocalDeployment -BranchName main -Sha $sha

        ($script:lastRunArguments -contains '8080:80') | Should Be $true
    }

    It 'counts a Compose environment for the single-environment rule' {
        $script:fakeContainers['ova-nequi-compose-laboratory'] = @{
            Id = ('e' * 64)
            Image = 'ova-nequi:compose-laboratory'
            Running = $true
            Label = ''
        }

        { Invoke-LocalDeployment -BranchName Integration -Sha $sha } |
            Should Throw 'More than one OVA application environment is running; deployment is blocked.'
    }

    It 'stops Integration and starts Laboratory without touching unrelated containers' {
        Invoke-LocalDeployment -BranchName Laboratory -Sha $sha

        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $false
        $script:fakeContainers['ova-nequi-laboratory'].Running | Should Be $true
        $script:fakeContainers['ova-nequi-laboratory'].Image | Should Be "ova-nequi:laboratory-$sha"
        $script:fakeContainers['ova-nequi-app'].Running | Should Be $false
    }

    It 'restores the previous environment after a failed health check' {
        Mock Wait-LocalApplication {
            if ($ContainerName -eq 'ova-nequi-laboratory') { throw 'Health check failed' }
        }

        { Invoke-LocalDeployment -BranchName Laboratory -Sha $sha } | Should Throw 'Health check failed'
        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $true
        $script:fakeContainers.ContainsKey('ova-nequi-laboratory') | Should Be $false
    }

    It 'restores the old target container if replacing its own environment fails' {
        Mock Wait-LocalApplication { throw 'Health check failed' } -ParameterFilter {
            $ContainerName -eq 'ova-nequi-integration' -and
            $script:fakeContainers[$ContainerName].Image -ne 'ova-nequi:integration-old'
        }

        { Invoke-LocalDeployment -BranchName Integration -Sha $sha } | Should Throw 'Health check failed'
        $script:fakeContainers['ova-nequi-integration'].Image | Should Be 'ova-nequi:integration-old'
        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $true
        $script:fakeContainers.ContainsKey('ova-nequi-integration-deploy-backup') | Should Be $false
    }

    It 'restores a renamed target even when Docker loses the rename response' {
        Mock Invoke-DockerCommand {
            $script:fakeContainers[$Arguments[2]] = $script:fakeContainers[$Arguments[1]]
            $script:fakeContainers.Remove($Arguments[1])
            throw 'Docker response lost'
        } -ParameterFilter {
            $Arguments[0] -eq 'rename' -and $Arguments[1] -eq 'ova-nequi-integration'
        }

        { Invoke-LocalDeployment -BranchName Integration -Sha $sha } | Should Throw 'Docker response lost'
        $script:fakeContainers['ova-nequi-integration'].Image | Should Be 'ova-nequi:integration-old'
        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $true
        $script:fakeContainers.ContainsKey('ova-nequi-integration-deploy-backup') | Should Be $false
    }

    It 'refuses a stale commit before changing containers' {
        Mock Assert-CurrentCommit { throw 'Stale commit' }

        { Invoke-LocalDeployment -BranchName Laboratory -Sha $sha } | Should Throw 'Stale commit'
        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $true
        Assert-MockCalled Invoke-DockerCommand -Times 0 -Exactly -Scope It
    }

    It 'refuses to proceed when two environments are already running' {
        $script:fakeContainers['ova-nequi-app'].Running = $true

        { Invoke-LocalDeployment -BranchName Laboratory -Sha $sha } |
            Should Throw 'More than one OVA application environment is running; deployment is blocked.'
        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $true
        $script:fakeContainers['ova-nequi-app'].Running | Should Be $true
    }

    It 'refuses to overwrite a backup from an interrupted deployment' {
        $script:fakeContainers['ova-nequi-app-deploy-backup'] = @{
            Id = ('d' * 64)
            Image = 'ova-nequi:latest'
            Running = $false
            Label = ''
        }

        { Invoke-LocalDeployment -BranchName Laboratory -Sha $sha } |
            Should Throw 'Backup container ova-nequi-app-deploy-backup already exists; inspect it before deploying.'
        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $true
    }

    # Al final del Describe: en Pester 3.4 el Mock de Get-NetTCPConnection de este
    # caso sigue activo para el resto del Describe. Se usa el puerto de Laboratory
    # porque ninguna prueba posterior despliega ese ambiente.
    It 'refuses to deploy when the environment port is busy' {
        Mock Get-NetTCPConnection { [pscustomobject]@{ OwningProcess = 4242 } } -ParameterFilter {
            $LocalPort -eq 8083
        }

        { Invoke-LocalDeployment -BranchName Laboratory -Sha $sha } |
            Should Throw 'Port 8083 for Laboratory is already in use by another process; stop it before deploying.'
        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $true
        $script:fakeContainers.ContainsKey('ova-nequi-laboratory') | Should Be $false
    }
}

# Pester 3.4 keeps mocks registered inside an It alive for the rest of the Describe, so the
# production assertions run in their own Describe with a fresh fixture and no leaked mocks.
Describe 'Production must stay stopped for non-main deployments' {
    BeforeEach {
        $script:fakeContainers = @{
            'ova-nequi-integration' = @{ Id = ('a' * 64); Image = 'ova-nequi:integration-old'; Running = $true; Label = '' }
            'ova-nequi-app' = @{ Id = ('b' * 64); Image = 'ova-nequi:latest'; Running = $false; Label = '' }
        }
        Mock Assert-CurrentCommit {}
        Mock Wait-LocalApplication {}
        Mock Get-NetTCPConnection {}
        Mock Invoke-DockerCommand {
            switch ($Arguments[0]) {
                'image' { return 'sha256:test' }
                'ps' { return @($script:fakeContainers.Keys) }
                'inspect' {
                    $container = $script:fakeContainers[$Arguments[-1]]
                    if ($Arguments[2] -eq '{{.Id}}|{{.Config.Image}}|{{.State.Running}}') {
                        return "$($container.Id)|$($container.Image)|$($container.Running.ToString().ToLowerInvariant())"
                    }
                    if ($Arguments[2] -eq '{{.Id}}') { return $container.Id }
                    if ($Arguments[2] -eq '{{.State.Running}}') { return $container.Running.ToString().ToLowerInvariant() }
                    return $container.Label
                }
                'stop' { $script:fakeContainers[$Arguments[1]].Running = $false }
                'start' { $script:fakeContainers[$Arguments[1]].Running = $true }
                'rename' {
                    $script:fakeContainers[$Arguments[2]] = $script:fakeContainers[$Arguments[1]]
                    $script:fakeContainers.Remove($Arguments[1])
                }
                'run' {
                    $target = $Arguments[[array]::IndexOf($Arguments, '--name') + 1]
                    $label = $Arguments[[array]::IndexOf($Arguments, '--label') + 1]
                    $script:fakeContainers[$target] = @{
                        Id = ('c' * 64)
                        Image = $Arguments[-1]
                        Running = $true
                        Label = $label.Split('=')[1]
                    }
                    return 'new-container'
                }
                'rm' { $script:fakeContainers.Remove($Arguments[-1]) }
                default { throw "Unexpected Docker operation: $($Arguments -join ' ')" }
            }
        }
    }

    It 'verifies production stays stopped after deploying a non-main branch' {
        Invoke-LocalDeployment -BranchName Integration -Sha $sha

        $script:fakeContainers['ova-nequi-app'].Running | Should Be $false
        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $true
        Assert-MockCalled Invoke-DockerCommand -Times 1 -Exactly -Scope It -ParameterFilter {
            $Arguments[0] -eq 'inspect' -and
            $Arguments[2] -eq '{{.State.Running}}' -and
            $Arguments[3] -eq 'ova-nequi-app'
        }
    }

    It 'blocks and rolls back when production is running after a non-main deployment' {
        $script:fakeContainers['ova-nequi-app'].Running = $true
        $script:fakeContainers['ova-nequi-integration'].Running = $false
        Mock Invoke-DockerCommand {
            $script:fakeContainers['ova-nequi-app'].Running = $true
        } -ParameterFilter {
            $Arguments[0] -eq 'stop' -and $Arguments[1] -eq 'ova-nequi-app'
        }

        $msg = ''
        try { Invoke-LocalDeployment -BranchName Integration -Sha $sha } catch { $msg = $_.Exception.Message }
        $msg | Should Match 'production must remain stopped'
        $script:fakeContainers['ova-nequi-app'].Running | Should Be $true
        # Rollback restores the pre-deployment state: integration was stopped before this run.
        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $false
        $script:fakeContainers['ova-nequi-integration'].Image | Should Be 'ova-nequi:integration-old'
    }

    It 'keeps production running when the main branch is deployed' {
        Invoke-LocalDeployment -BranchName main -Sha $sha

        $script:fakeContainers['ova-nequi-app'].Running | Should Be $true
        $script:fakeContainers['ova-nequi-app'].Image | Should Be "ova-nequi:main-$sha"
        $script:fakeContainers['ova-nequi-integration'].Running | Should Be $false
    }
}

Describe 'Environment port map' {
    It 'assigns one distinct port per environment' {
        $EnvironmentPorts['main'] | Should Be 8080
        $EnvironmentPorts['Integration'] | Should Be 8082
        $EnvironmentPorts['Laboratory'] | Should Be 8083
        @($EnvironmentPorts.Values | Sort-Object -Unique).Count | Should Be 3
    }

    It 'keeps docker-compose.yml in sync with the port map' {
        $compose = Get-Content (Join-Path $repoRoot 'docker-compose.yml') -Raw

        foreach ($port in $EnvironmentPorts.Values) {
            ([regex]::Matches($compose, [regex]::Escape("`"$port`:80`""))).Count | Should Be 1
        }
    }

    It 'keeps one friendly URL per environment matching its port' {
        foreach ($branch in $EnvironmentPorts.Keys) {
            $url = [uri]$EnvironmentUrls[$branch]

            $url.Port | Should Be $EnvironmentPorts[$branch]
            $url.Host | Should Be "$($branch.ToLowerInvariant()).localhost"
        }
    }
}
