[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$ServerUrl,

    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$ProjectKey,

    [Parameter(Mandatory = $true)]
    [ValidateSet('Integration', 'Laboratory', 'main')]
    [string]$Branch,

    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[0-9a-f]{40}$')]
    [string]$CommitSha,

    [ValidateNotNullOrEmpty()]
    [string]$OutputRoot = 'C:\Users\forer\Documents\Politecnico Gran Colombiano Gustavo Forero\OVA NEQUI\SonarQube-Reportes',

    [ValidateNotNullOrEmpty()]
    [string]$TaskReport = '.scannerwork\report-task.txt',

    [ValidateRange(1, 60)]
    [int]$TimeoutMinutes = 10,

    [ValidateRange(5, 60)]
    [int]$PollSeconds = 15,

    # API reads right after an analysis can be slow while SonarQube indexes the report.
    [ValidateRange(5, 300)]
    [int]$ApiTimeoutSeconds = 60,

    [ValidateRange(1, 5)]
    [int]$ApiRetries = 3,

    [ValidateRange(1, 60)]
    [int]$RetrySleepSeconds = 10
)

$ErrorActionPreference = 'Stop'

function Get-SonarAuthHeaders {
    if ([string]::IsNullOrWhiteSpace($env:SONAR_AUTH_TOKEN)) {
        throw 'Jenkins did not provide the SonarQube analysis token.'
    }
    $auth = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("$($env:SONAR_AUTH_TOKEN):"))
    return @{ Authorization = "Basic $auth" }
}

function Get-SonarAnalysisStatus {
    param(
        [string]$Uri,
        [hashtable]$Headers,
        [string]$TaskReportPath,
        [int]$Timeout,
        [int]$Poll,
        [int]$ApiTimeout = 60
    )

    if (-not (Test-Path -LiteralPath $TaskReportPath -PathType Leaf)) {
        throw 'SonarQube scanner did not produce its task report; the analysis result cannot be verified.'
    }
    $taskLines = @(Get-Content -LiteralPath $TaskReportPath | Where-Object { $_ -match '^ceTaskId=' })
    if ($taskLines.Count -ne 1 -or $taskLines[0] -notmatch '^ceTaskId=([A-Za-z0-9_-]+)$') {
        throw 'SonarQube scanner task report has an invalid task ID.'
    }
    $taskId = $Matches[1]
    $taskUri = "$Uri/api/ce/task?id=$([Uri]::EscapeDataString($taskId))"
    $deadline = (Get-Date).AddMinutes($Timeout)

    do {
        try {
            $response = Invoke-RestMethod -Uri $taskUri -Headers $Headers -TimeoutSec $ApiTimeout
        }
        catch {
            # The server may still be busy processing the analysis: keep polling until the deadline.
            Write-Host "SonarQube did not answer the analysis task query: $($_.Exception.Message)"
            if ((Get-Date) -ge $deadline) {
                throw "Could not query the SonarQube analysis task: $($_.Exception.Message)"
            }
            Start-Sleep -Seconds $Poll
            continue
        }
        switch ($response.task.status) {
            'SUCCESS' { return 'SUCCESS' }
            'FAILED' { throw "SonarQube analysis task $taskId failed." }
            'CANCELED' { throw "SonarQube analysis task $taskId was canceled." }
            'PENDING' { Write-Host "SonarQube task $taskId is pending." }
            'IN_PROGRESS' { Write-Host "SonarQube task $taskId is in progress." }
            default { throw "SonarQube analysis task $taskId returned an unexpected status." }
        }
        if ((Get-Date) -ge $deadline) { break }
        Start-Sleep -Seconds $Poll
    } while ((Get-Date) -lt $deadline)

    throw "Timed out waiting for SonarQube analysis task $taskId."
}

function Export-SonarReports {
    param(
        [string]$Uri,
        [string]$Key,
        [string]$BranchName,
        [string]$Sha,
        [string]$Root,
        [string]$TaskReportPath,
        [int]$Timeout,
        [int]$Poll,
        [int]$ApiTimeout = 60,
        [int]$ApiRetries = 3,
        [int]$RetrySleep = 10
    )

    $headers = Get-SonarAuthHeaders
    $deadline = (Get-Date).AddMinutes($Timeout)

    function Invoke-SonarApi {
        param([string]$Path)
        $attempt = 0
        while ($true) {
            $attempt++
            if ((Get-Date) -ge $deadline) {
                throw "SonarQube export exceeded the $Timeout minute timeout."
            }
            try {
                return Invoke-RestMethod -Uri "$Uri/$Path" -Headers $headers -TimeoutSec $ApiTimeout
            }
            catch {
                $reason = $_.Exception.Message
                if ($attempt -ge $ApiRetries) {
                    throw "Could not query SonarQube at $Uri/$Path`: $reason"
                }
                # Right after an analysis SonarQube may still be indexing, so a slow or
                # dropped query is usually temporary: wait and try again.
                Write-Host "SonarQube did not answer $Path (attempt $attempt of $ApiRetries): $reason"
                Write-Host "Retrying in $RetrySleep seconds..."
                Start-Sleep -Seconds $RetrySleep
            }
        }
    }

    $analysisStatus = Get-SonarAnalysisStatus -Uri $Uri -Headers $headers `
        -TaskReportPath $TaskReportPath -Timeout $Timeout -Poll $Poll -ApiTimeout $ApiTimeout

    $project = Invoke-SonarApi -Path "api/projects/search?projectKeys=$([Uri]::EscapeDataString($Key))"
    $component = @($project.components | Where-Object { $_.key -ceq $Key })
    if ($component.Count -ne 1) {
        throw "SonarQube project $Key was not found after the analysis."
    }
    $lastAnalysisDate = $component[0].lastAnalysisDate
    $analyzedRevision = $component[0].revision

    $issues = @()
    $page = 1
    do {
        $batch = Invoke-SonarApi -Path "api/issues/search?componentKeys=$([Uri]::EscapeDataString($Key))&ps=100&p=$page"
        if ($batch.issues) { $issues += @($batch.issues) }
        $page++
    } while ($batch.issues -and $issues.Count -lt $batch.paging.total -and $page -le 200)

    $metricKeys = 'alert_status,bugs,code_smells,vulnerabilities,security_hotspots,coverage,duplicated_lines_density,ncloc,reliability_rating,security_rating,sqale_rating,new_coverage,new_violations'
    $measures = Invoke-SonarApi -Path "api/measures/component?component=$([Uri]::EscapeDataString($Key))&metricKeys=$metricKeys"

    $qualityGate = 'UNKNOWN'
    $qualityGateConditions = @()
    try {
        $qg = Invoke-SonarApi -Path "api/qualitygates/project_status?projectKey=$([Uri]::EscapeDataString($Key))"
        if ($qg.projectStatus -and $qg.projectStatus.status) { $qualityGate = $qg.projectStatus.status }
        if ($qg.projectStatus -and $qg.projectStatus.conditions) {
            $qualityGateConditions = @($qg.projectStatus.conditions | ForEach-Object {
                [ordered]@{
                    metric         = $_.metricKey
                    status         = $_.status
                    comparator     = $_.comparator
                    actualValue    = $_.actualValue
                    errorThreshold = $_.errorThreshold
                }
            })
        }
    }
    catch {
        Write-Host "Quality Gate status could not be read; it remains informational: $($_.Exception.Message)"
    }

    $ruleNames = @{}
    foreach ($issue in $issues) {
        if (-not $ruleNames.ContainsKey($issue.rule)) {
            try {
                $rule = Invoke-SonarApi -Path "api/rules/show?key=$([Uri]::EscapeDataString($issue.rule))"
                $ruleNames[$issue.rule] = $rule.rule.name
            }
            catch { $ruleNames[$issue.rule] = '' }
        }
    }

    $exportedAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
    $folderName = "${stamp}_${BranchName}_$($Sha.Substring(0, 7))"
    $runFolder = Join-Path $Root $folderName
    $suffix = 1
    while (Test-Path -LiteralPath $runFolder) {
        $runFolder = Join-Path $Root ("{0}-{1}" -f $folderName, $suffix)
        $suffix++
    }
    New-Item -ItemType Directory -Path $runFolder -Force | Out-Null

    # @() keeps the row collection an array even when the analysis has a single finding.
    $rows = @(foreach ($issue in $issues) {
        $impact = ''
        if ($issue.impacts) {
            $impact = ($issue.impacts | ForEach-Object { "$($_.softwareQuality):$($_.severity)" }) -join '; '
        }
        [PSCustomObject]@{
            Rama          = $BranchName
            Commit        = $Sha
            FechaExport   = $exportedAt
            Proyecto      = $Key
            Tipo          = $issue.type
            Severidad     = $issue.severity
            Estado        = $issue.status
            Regla         = $issue.rule
            NombreRegla   = $ruleNames[$issue.rule]
            Archivo       = if ($issue.component) { ($issue.component -replace "^$([regex]::Escape($Key)):", '') } else { '' }
            Linea         = $issue.line
            Mensaje       = $issue.message
            Esfuerzo      = $issue.effort
            Autor         = $issue.author
            AtributoLimpio = $issue.cleanCodeAttribute
            Impacto       = $impact
            Creado        = $issue.creationDate
        }
    })
    $expected = @()
    if ($rows.Count -gt 0) {
        $csvPath = Join-Path $runFolder 'hallazgos.csv'
        $rows | Export-Csv -Path $csvPath -NoTypeInformation -Encoding UTF8
        $expected += $csvPath
    }

    $hallazgosPath = Join-Path $runFolder 'hallazgos.json'
    [ordered]@{
        project        = $Key
        rama           = $BranchName
        commit         = $Sha
        exportedAt     = $exportedAt
        analysisStatus = $analysisStatus
        qualityGate    = $qualityGate
        issuesTotal    = $issues.Count
        issues         = $issues
        ruleNames      = $ruleNames
    } | ConvertTo-Json -Depth 20 | Set-Content -Path $hallazgosPath -Encoding UTF8
    $expected += $hallazgosPath

    $metricasPath = Join-Path $runFolder 'metricas.json'
    [ordered]@{
        project        = $Key
        rama           = $BranchName
        commit         = $Sha
        exportedAt     = $exportedAt
        analysisStatus = $analysisStatus
        qualityGate    = $qualityGate
        measures       = $measures
    } | ConvertTo-Json -Depth 12 | Set-Content -Path $metricasPath -Encoding UTF8
    $expected += $metricasPath

    $qualityGatePath = Join-Path $runFolder 'quality-gate.json'
    [ordered]@{
        project    = $Key
        rama       = $BranchName
        commit     = $Sha
        exportedAt = $exportedAt
        status     = $qualityGate
        conditions = $qualityGateConditions
    } | ConvertTo-Json -Depth 8 | Set-Content -Path $qualityGatePath -Encoding UTF8
    $expected += $qualityGatePath

    foreach ($condition in $qualityGateConditions) {
        if ($condition.status -eq 'ERROR') {
            Write-Host "Quality Gate condition failed: $($condition.metric) = $($condition.actualValue) (umbral: $($condition.comparator) $($condition.errorThreshold))"
        }
    }

    $manifest = [ordered]@{
        rama              = $BranchName
        commit            = $Sha
        proyecto          = $Key
        fecha             = $exportedAt
        resultadoAnalisis = $analysisStatus
        qualityGate       = $qualityGate
        qualityGateNota   = 'Informativo; no bloquea el despliegue.'
        ultimoAnalisis    = $lastAnalysisDate
        revisionAnalizada = $analyzedRevision
        totalHallazgos    = $issues.Count
        archivos          = @('hallazgos.json', 'metricas.json', 'quality-gate.json', 'manifiesto.json')
        estado            = 'completado'
    }
    $manifestPath = Join-Path $runFolder 'manifiesto.json'
    $manifest | ConvertTo-Json -Depth 6 | Set-Content -Path $manifestPath -Encoding UTF8
    $expected += $manifestPath

    foreach ($path in $expected) {
        $check = Get-Item -LiteralPath $path -ErrorAction SilentlyContinue
        if ($null -eq $check -or $check.Length -le 0) {
            throw "Export verification failed: $path is missing or empty."
        }
    }
    if ($rows.Count -ne $issues.Count) {
        throw "Export verification failed: wrote $($rows.Count) rows for $($issues.Count) findings."
    }

    $pointer = [ordered]@{
        carpeta   = Split-Path -Path $runFolder -Leaf
        manifiesto = 'manifiesto.json'
        rama      = $BranchName
        commit    = $Sha
        fecha     = $exportedAt
        resultado = $analysisStatus
        estado    = 'completado'
    }
    $pointer | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $Root 'ultimo-manifiesto.json') -Encoding UTF8

    Write-Host "SonarQube export completed at $runFolder"
    Write-Host "Analysis result: $analysisStatus; Quality Gate (informational): $qualityGate"
    return $runFolder
}

if ($MyInvocation.InvocationName -ne '.') {
    $null = Export-SonarReports -Uri $ServerUrl.TrimEnd('/') -Key $ProjectKey -BranchName $Branch `
        -Sha $CommitSha -Root $OutputRoot -TaskReportPath $TaskReport `
        -Timeout $TimeoutMinutes -Poll $PollSeconds `
        -ApiTimeout $ApiTimeoutSeconds -ApiRetries $ApiRetries -RetrySleep $RetrySleepSeconds
}
