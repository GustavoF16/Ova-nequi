$scriptPath = Join-Path $PSScriptRoot 'export-sonarqube-report.ps1'
$sha = '0123456789abcdef0123456789abcdef01234567'

# NOTE: Pester 3.4 only exposes $script:-scoped configuration to mock bodies when the
# mocked command is invoked from the test file itself. The script under test runs as a
# child script (the same way Jenkins runs it), so the responder reads $global: state.
$responderBody = {
    if ($Uri -like '*/api/system/status*') { return @{ version = '26.12.0'; status = 'UP' } }
    if ($Uri -like '*/api/ce/task*') {
        if ([int]$global:sonarResponderFailTaskTimes -gt 0) {
            $global:sonarResponderFailTaskTimes = [int]$global:sonarResponderFailTaskTimes - 1
            throw 'The operation has timed out.'
        }
        return @{ task = @{ status = $global:sonarResponderAnalysisStatus } }
    }
    if ($Uri -like '*/api/projects/search*') {
        return @{ components = @(@{ key = 'OVA-Nequi-Integration'; revision = $global:sonarResponderSha; lastAnalysisDate = '2026-12-14T00:00:00Z' }) }
    }
    if ($Uri -like '*/api/issues/search*') {
        if ($global:sonarResponderFailIssues) { throw 'Connection reset' }
        if ([int]$global:sonarResponderFailIssuesTimes -gt 0) {
            $global:sonarResponderFailIssuesTimes = [int]$global:sonarResponderFailIssuesTimes - 1
            throw 'The operation has timed out.'
        }
        return @{
            issues  = @(@{
                    key          = 'issue-1'
                    rule         = 'typescript:S2245'
                    type         = 'VULNERABILITY'
                    severity     = 'MAJOR'
                    status       = 'OPEN'
                    component    = 'OVA-Nequi-Integration:src/app/services/logging.service.ts'
                    line         = 10
                    message      = 'Make sure that using this pseudorandom number generator is safe here.'
                    effort       = '5min'
                    creationDate = '2026-12-01T00:00:00Z'
                    impacts      = @(@{ softwareQuality = 'SECURITY'; severity = 'HIGH' })
                })
            paging = @{ total = 1 }
        }
    }
    if ($Uri -like '*/api/measures/component*') {
        return @{ component = @{ measures = @(@{ metric = 'ncloc'; value = '100' }) } }
    }
    if ($Uri -like '*/api/qualitygates/project_status*') {
        if ($global:sonarResponderFailQualityGate) { throw 'Connection reset' }
        return @{ projectStatus = @{
            status     = $global:sonarResponderQualityGate
            conditions = @(@{
                metricKey      = 'new_coverage'
                status         = $global:sonarResponderQualityGate
                comparator     = 'LT'
                actualValue    = '65.0'
                errorThreshold = '80'
            })
        } }
    }
    if ($Uri -like '*/api/rules/show*') { return @{ rule = @{ name = 'Rules should not be vulnerable' } } }
    throw "Unexpected URI: $Uri"
}

Describe 'SonarQube report export' {
    BeforeEach {
        $global:sonarResponderAnalysisStatus = 'SUCCESS'
        $global:sonarResponderQualityGate = 'OK'
        $global:sonarResponderFailIssues = $false
        $global:sonarResponderFailIssuesTimes = 0
        $global:sonarResponderFailTaskTimes = 0
        $global:sonarResponderFailQualityGate = $false
        $global:sonarResponderSha = $sha
        $script:oldToken = $env:SONAR_AUTH_TOKEN
        $env:SONAR_AUTH_TOKEN = 'test-token'
        $script:outRoot = Join-Path $TestDrive 'reportes'
        if (Test-Path -LiteralPath $script:outRoot) {
            Remove-Item -LiteralPath $script:outRoot -Recurse -Force
        }
        New-Item -ItemType Directory -Path $script:outRoot -Force | Out-Null
        $script:taskReport = Join-Path $TestDrive 'report-task.txt'
        Set-Content -Path $script:taskReport -Value 'ceTaskId=task-42' -Encoding UTF8
        Mock Start-Sleep {}
        Mock Invoke-RestMethod $responderBody
    }

    AfterEach {
        $env:SONAR_AUTH_TOKEN = $script:oldToken
        Remove-Variable -Name sonarResponderAnalysisStatus, sonarResponderQualityGate, `
            sonarResponderFailIssues, sonarResponderFailIssuesTimes, sonarResponderFailTaskTimes, sonarResponderFailQualityGate, sonarResponderSha `
            -Scope Global -ErrorAction SilentlyContinue
    }

    It 'exports findings, metrics and a manifest identifying the run' {
        & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
            -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $script:taskReport

        $pointerPath = Join-Path $script:outRoot 'ultimo-manifiesto.json'
        Test-Path -LiteralPath $pointerPath | Should Be $true
        $pointer = Get-Content -LiteralPath $pointerPath -Raw | ConvertFrom-Json
        $pointer.rama | Should Be 'Integration'
        $pointer.commit | Should Be $sha
        $pointer.resultado | Should Be 'SUCCESS'
        $pointer.estado | Should Be 'completado'

        $runFolder = Join-Path $script:outRoot $pointer.carpeta
        $manifest = Get-Content -LiteralPath (Join-Path $runFolder 'manifiesto.json') -Raw | ConvertFrom-Json
        $manifest.rama | Should Be 'Integration'
        $manifest.commit | Should Be $sha
        $manifest.resultadoAnalisis | Should Be 'SUCCESS'
        $manifest.qualityGate | Should Be 'OK'
        $manifest.fecha | Should Not BeNullOrEmpty
        $manifest.totalHallazgos | Should Be 1

        $csv = @(Import-Csv -Path (Join-Path $runFolder 'hallazgos.csv'))
        $csv.Count | Should Be 1
        $csv[0].Rama | Should Be 'Integration'
        $csv[0].Commit | Should Be $sha
        $csv[0].NombreRegla | Should Be 'Rules should not be vulnerable'

        foreach ($name in @('hallazgos.json', 'metricas.json', 'manifiesto.json')) {
            (Get-Item -LiteralPath (Join-Path $runFolder $name)).Length | Should BeGreaterThan 0
        }
    }

    It 'never overwrites previous exports' {
        & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
            -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $script:taskReport
        $first = (Get-Content -LiteralPath (Join-Path $script:outRoot 'ultimo-manifiesto.json') -Raw | ConvertFrom-Json).carpeta

        Start-Sleep -Seconds 1
        & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
            -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $script:taskReport
        $second = (Get-Content -LiteralPath (Join-Path $script:outRoot 'ultimo-manifiesto.json') -Raw | ConvertFrom-Json).carpeta

        $second | Should Not Be $first
        Test-Path -LiteralPath (Join-Path $script:outRoot $first) | Should Be $true
        Test-Path -LiteralPath (Join-Path $script:outRoot $second) | Should Be $true
    }

    # The Quality Gate is strictly informational: it is recorded, never enforced.
    It 'publishes the report even when the Quality Gate fails' {
        $global:sonarResponderQualityGate = 'ERROR'

        & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
            -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $script:taskReport

        $pointer = Get-Content -LiteralPath (Join-Path $script:outRoot 'ultimo-manifiesto.json') -Raw | ConvertFrom-Json
        $pointer.estado | Should Be 'completado'
        $manifest = Get-Content -LiteralPath (Join-Path (Join-Path $script:outRoot $pointer.carpeta) 'manifiesto.json') -Raw | ConvertFrom-Json
        $manifest.resultadoAnalisis | Should Be 'SUCCESS'
        $manifest.qualityGate | Should Be 'ERROR'
        $manifest.qualityGateNota | Should Match 'Informativo'

        $gatePath = Join-Path (Join-Path $script:outRoot $pointer.carpeta) 'quality-gate.json'
        Test-Path -LiteralPath $gatePath | Should Be $true
        $gate = Get-Content -LiteralPath $gatePath -Raw | ConvertFrom-Json
        $gate.status | Should Be 'ERROR'
        $gate.conditions[0].metric | Should Be 'new_coverage'
        $gate.conditions[0].errorThreshold | Should Be '80'
    }

    It 'publishes the report even when the Quality Gate cannot be read' {
        $global:sonarResponderFailQualityGate = $true

        & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
            -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $script:taskReport

        $pointer = Get-Content -LiteralPath (Join-Path $script:outRoot 'ultimo-manifiesto.json') -Raw | ConvertFrom-Json
        $pointer.estado | Should Be 'completado'
        $manifest = Get-Content -LiteralPath (Join-Path (Join-Path $script:outRoot $pointer.carpeta) 'manifiesto.json') -Raw | ConvertFrom-Json
        $manifest.qualityGate | Should Be 'UNKNOWN'
    }

    # A timeout right after the analysis must not discard the whole export.
    It 'retries a transient SonarQube timeout instead of failing the export' {
        $global:sonarResponderFailIssuesTimes = 1

        & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
            -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $script:taskReport

        $pointer = Get-Content -LiteralPath (Join-Path $script:outRoot 'ultimo-manifiesto.json') -Raw | ConvertFrom-Json
        $pointer.estado | Should Be 'completado'
        Assert-MockCalled Start-Sleep -Times 1 -Exactly -Scope It
    }

    # The task query can time out while SonarQube is still processing the analysis.
    It 're-polls when the analysis task query times out instead of failing' {
        $global:sonarResponderFailTaskTimes = 1

        & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
            -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $script:taskReport

        $pointer = Get-Content -LiteralPath (Join-Path $script:outRoot 'ultimo-manifiesto.json') -Raw | ConvertFrom-Json
        $pointer.estado | Should Be 'completado'
        Assert-MockCalled Start-Sleep -Times 1 -Exactly -Scope It
    }

    It 'refuses to export without a SonarQube token' {
        $env:SONAR_AUTH_TOKEN = ''
        { & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
                -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $script:taskReport } |
            Should Throw 'Jenkins did not provide the SonarQube analysis token.'
        Test-Path -LiteralPath (Join-Path $script:outRoot 'ultimo-manifiesto.json') | Should Be $false
    }

    It 'does not publish the pointer when the analysis did not succeed' {
        $global:sonarResponderAnalysisStatus = 'FAILED'
        { & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
                -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $script:taskReport } |
            Should Throw 'failed'
        Test-Path -LiteralPath (Join-Path $script:outRoot 'ultimo-manifiesto.json') | Should Be $false
    }

    It 'does not publish the pointer when the findings cannot be read' {
        $global:sonarResponderFailIssues = $true
        { & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
                -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $script:taskReport } |
            Should Throw 'Connection reset'
        Test-Path -LiteralPath (Join-Path $script:outRoot 'ultimo-manifiesto.json') | Should Be $false
    }

    It 'blocks when the scanner task report is missing' {
        $missing = Join-Path $TestDrive 'absent-report.txt'
        { & $scriptPath -ServerUrl 'http://localhost:9000' -ProjectKey 'OVA-Nequi-Integration' `
                -Branch 'Integration' -CommitSha $sha -OutputRoot $script:outRoot -TaskReport $missing } |
            Should Throw 'did not produce its task report'
    }
}
