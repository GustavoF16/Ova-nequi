$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($env:JENKINS_URL)) {
    throw 'The JENKINS_URL Actions variable is required.'
}

if ([string]::IsNullOrWhiteSpace($env:JENKINS_USER)) {
    throw 'The JENKINS_USER Actions variable is required.'
}

if ([string]::IsNullOrWhiteSpace($env:JENKINS_API_TOKEN)) {
    throw 'The JENKINS_API_TOKEN Actions secret is required.'
}

$jenkinsUrl = $env:JENKINS_URL.TrimEnd('/')
$credentials = '{0}:{1}' -f $env:JENKINS_USER, $env:JENKINS_API_TOKEN
$encodedCredentials = [Convert]::ToBase64String(
    [System.Text.Encoding]::UTF8.GetBytes($credentials)
)
$headers = @{
    Authorization = "Basic $encodedCredentials"
}

$crumb = Invoke-RestMethod `
    -Uri "$jenkinsUrl/crumbIssuer/api/json" `
    -Method Get `
    -Headers $headers `
    -TimeoutSec 20 `
    -MaximumRedirection 0

if ([string]::IsNullOrWhiteSpace($crumb.crumbRequestField) -or
    [string]::IsNullOrWhiteSpace($crumb.crumb)) {
    throw 'Jenkins did not return a valid CSRF crumb.'
}

$headers[$crumb.crumbRequestField] = $crumb.crumb
$response = Invoke-WebRequest `
    -Uri "$jenkinsUrl/job/OVA-Nequi-Pipeline/build" `
    -Method Post `
    -Headers $headers `
    -TimeoutSec 30 `
    -MaximumRedirection 0 `
    -UseBasicParsing

if ($response.StatusCode -lt 200 -or $response.StatusCode -ge 300) {
    throw "Jenkins rejected the build request with HTTP $($response.StatusCode)."
}

Write-Output "Jenkins accepted the build request for CI commit $env:CI_COMMIT_SHA."
if ($response.Headers.Location) {
    Write-Output "Jenkins queue item: $($response.Headers.Location)"
}
