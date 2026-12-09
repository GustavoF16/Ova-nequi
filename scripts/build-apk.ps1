$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    npm run build -- --configuration=production
    if ($LASTEXITCODE -ne 0) { throw 'Angular build failed.' }

    npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw 'Capacitor sync failed.' }

    Push-Location android
    try {
        .\gradlew.bat assembleDebug --no-daemon
        if ($LASTEXITCODE -ne 0) { throw 'Gradle assembleDebug failed.' }
    } finally {
        Pop-Location
    }

    $apk = Join-Path $root 'android\app\build\outputs\apk\debug\app-debug.apk'
    if (-not (Test-Path $apk)) { throw "APK not found: $apk" }
    Write-Host "APK generated: $apk"
} finally {
    Pop-Location
}
