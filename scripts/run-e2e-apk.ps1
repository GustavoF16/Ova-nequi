<#
.SYNOPSIS
  Lanzador supervisado del E2E de la APK Android (scripts/e2e-apk-smoke.mjs).

.DESCRIPTION
  1. Resuelve el dispositivo (E2E_APK_SERIAL, -Serial o un unico dispositivo conectado).
  2. Comprueba que la pantalla este encendida y sin bloqueo (no desbloquea ni cambia ajustes).
  3. Lanza el script Node en un proceso hijo con salida a un archivo de log e imprime
     avance cada 15 s: tiempo, pasos OK/FAIL y el paso actual.
  4. Guardianes de suspension (para no quedarse colgado ni en un ciclo sin progreso):
     - Si en los primeros -FirstOutputTimeoutSec segundos (60 por defecto) el log sigue
       vacio, suspende la corrida (termina el arbol de procesos) y sale con codigo 124.
     - Si despues de haber avance pasan mas de -StallTimeoutSec segundos (330 por
       defecto) sin salida nueva, tambien suspende. 0 desactiva cada guardian.
  5. Al terminar retira el reenvio adb tcp:<E2E_CDP_PORT> salvo -KeepForward.

  Documentacion completa: docs/35-e2e-apk-smoke.md

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-e2e-apk.ps1 -Serial <serial>

.EXAMPLE
  pwsh -NoProfile -File scripts/run-e2e-apk.ps1 -Serial emulator-5554   # Ubuntu (PowerShell 7)

.EXAMPLE
  $env:E2E_APK_SERIAL='emulator-5554'; npm run test:e2e:apk:guard

.PARAMETER ResolveOnly
  Solo resuelve dispositivo, paquete y ambiente (E2E_RESOLVE_ONLY=1) sin ejecutar la corrida.
#>
[CmdletBinding()]
param(
  [string]$Serial = $env:E2E_APK_SERIAL,
  [string]$Package = $env:E2E_APK_PACKAGE,
  [string]$ApkPath = $env:E2E_APK_PATH,
  [switch]$KeepData,
  [switch]$ResolveOnly,
  [switch]$SkipScreenCheck,
  [switch]$KeepForward,
  [int]$FirstOutputTimeoutSec = 60,
  [int]$StallTimeoutSec = 330,
  [int]$HeartbeatSec = 15,
  [string]$LogFile = ''
)

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$repoRoot = Split-Path -Parent $PSScriptRoot

$adbPath = $env:ADB_PATH
if (-not $adbPath -or -not (Test-Path -LiteralPath $adbPath)) {
  $candidate = ''
  if ($env:LOCALAPPDATA) { $candidate = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe' }
  if (-not $candidate -or -not (Test-Path -LiteralPath $candidate)) {
    # Linux/macOS: ANDROID_HOME o ANDROID_SDK_ROOT (definidos en .bashrc).
    $sdkRoot = ''
    if ($env:ANDROID_HOME) { $sdkRoot = $env:ANDROID_HOME }
    elseif ($env:ANDROID_SDK_ROOT) { $sdkRoot = $env:ANDROID_SDK_ROOT }
    if ($sdkRoot) { $candidate = Join-Path $sdkRoot 'platform-tools/adb' }
  }
  if ($candidate -and (Test-Path -LiteralPath $candidate)) { $adbPath = $candidate } else { $adbPath = 'adb' }
}

function Get-ConnectedSerials {
  param([string]$Adb)
  $raw = (& $Adb devices 2>&1 | Out-String)
  $items = @()
  foreach ($line in ($raw -split "`r?`n")) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith('List of devices')) { continue }
    $parts = $trimmed -split '\s+'
    if ($parts.Count -ge 2 -and $parts[1] -eq 'device') { $items += $parts[0] }
  }
  return $items
}

$connected = @(Get-ConnectedSerials -Adb $adbPath)
if (-not $Serial) {
  if ($connected.Count -eq 0) {
    "ESTADO=SIN_DISPOSITIVO: no hay ningun Android conectado con adb (revisa cable, depuracion USB y autorizacion RSA)."
    exit 2
  }
  if ($connected.Count -gt 1) {
    "ESTADO=VARIOS_DISPOSITIVOS: conectados: $($connected -join ', '). Usa -Serial o define E2E_APK_SERIAL."
    exit 2
  }
  $Serial = $connected[0]
}
if ($connected -notcontains $Serial) {
  "ESTADO=SERIAL_NO_CONECTADO: '$Serial' no esta conectado (disponibles: $($connected -join ', '))."
  exit 2
}

if ($Package) { $env:E2E_APK_PACKAGE = $Package }
if ($ApkPath) { $env:E2E_APK_PATH = $ApkPath }
if ($KeepData) { $env:E2E_APK_KEEP_DATA = '1' }
$env:E2E_APK_SERIAL = $Serial

if ($ResolveOnly) {
  $env:E2E_RESOLVE_ONLY = '1'
  Push-Location $repoRoot
  try {
    & node scripts/e2e-apk-smoke.mjs
    $rc = $LASTEXITCODE
  } finally {
    Pop-Location
  }
  exit $rc
}

if (-not $SkipScreenCheck) {
  $power = (& $adbPath -s $Serial shell dumpsys power 2>&1 | Out-String)
  $window = (& $adbPath -s $Serial shell dumpsys window 2>&1 | Out-String)
  $awake = [bool]($power -match 'mWakefulness=Awake')
  $locked = [bool]($window -match 'mDreamingLockscreen=true|isStatusBarKeyguard=true|isKeyguardShowing=true')
  if (-not $awake -or $locked) {
    "ESTADO=TELEFONO_BLOQUEADO_O_APAGADO (despierto=$awake bloqueado=$locked). Desbloquea la pantalla o usa -SkipScreenCheck."
    exit 3
  }
}

if (-not $LogFile) {
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  # $env:TEMP existe solo en Windows; en Linux/macOS usa TMPDIR o /tmp.
  $tempBase = if ($env:TEMP) { $env:TEMP } else { [System.IO.Path]::GetTempPath() }
  $LogFile = Join-Path $tempBase "e2e-apk-$stamp.log"
}
$logDir = Split-Path -Parent $LogFile
if ($logDir -and -not (Test-Path -LiteralPath $logDir)) {
  New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}
if (Test-Path -LiteralPath $LogFile) { Remove-Item -LiteralPath $LogFile -Force }

$cdpPort = if ($env:E2E_CDP_PORT) { $env:E2E_CDP_PORT } else { '9222' }

$exitCode = 1
try {
  "E2E APK | dispositivo: $Serial | paquete: $(if ($Package) { $Package } else { 'automatico' }) | log: $LogFile"
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $isWindows = [System.Runtime.InteropServices.RuntimeInformation]::IsOSPlatform([System.Runtime.InteropServices.OSPlatform]::Windows)
  if ($isWindows) {
    $psi.FileName = 'cmd.exe'
    $psi.Arguments = '/c node scripts\e2e-apk-smoke.mjs > "' + $LogFile + '" 2>&1'
  } else {
    # Linux/macOS: sh con 'exec' para que la imagen final sea el propio node
    # (asi $proc.Id apunta a node, no a un intermediario) y setsid abre una
    # sesion propia: el guardian puede matar todo el arbol con kill al grupo.
    $psi.FileName = '/bin/sh'
    $null = $psi.ArgumentList.Add('-c')
    $null = $psi.ArgumentList.Add("exec setsid node scripts/e2e-apk-smoke.mjs > '$LogFile' 2>&1")
  }
  $psi.WorkingDirectory = $repoRoot
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true

  $t0 = Get-Date
  $proc = [System.Diagnostics.Process]::Start($psi)
  $state = 'TERMINADO'
  $lastLen = 0
  $lastChange = $t0
  $nextBeat = $t0

  while (-not $proc.HasExited) {
    Start-Sleep -Seconds 2
    $len = 0
    if (Test-Path -LiteralPath $LogFile) { $len = (Get-Item -LiteralPath $LogFile).Length }
    $now = Get-Date
    if ($len -gt $lastLen) { $lastLen = $len; $lastChange = $now }
    $elapsed = ($now - $t0).TotalSeconds

    if ($FirstOutputTimeoutSec -gt 0 -and $len -eq 0 -and $elapsed -ge $FirstOutputTimeoutSec) {
      $state = "SUSPENDIDO_SIN_SALIDA_${FirstOutputTimeoutSec}S"
      break
    }
    if ($StallTimeoutSec -gt 0 -and $len -gt 0 -and ($now - $lastChange).TotalSeconds -ge $StallTimeoutSec) {
      $state = "SUSPENDIDO_SIN_AVANCE_${StallTimeoutSec}S"
      break
    }

    if ($HeartbeatSec -gt 0 -and $now -ge $nextBeat) {
      $okCount = 0
      $failCount = 0
      $lastStep = ''
      try {
        $content = Get-Content -Path $LogFile -Encoding UTF8 -ErrorAction Stop
        $okCount = @($content | Where-Object { $_ -match '^  OK ' }).Count
        $failCount = @($content | Where-Object { $_ -match '^  FAIL ' }).Count
        $lastStep = ($content | Where-Object { $_.Trim() -ne '' -and $_ -notmatch '\[consola:' } | Select-Object -Last 1)
      } catch {
        # Si el archivo se esta escribiendo, se reintenta en el siguiente latido.
      }
      "[{0:hh\:mm\:ss}] en ejecucion | OK={1} FAIL={2} | {3}" -f ($now - $t0), $okCount, $failCount, $lastStep
      $nextBeat = $now.AddSeconds($HeartbeatSec)
    }
  }

  if ($state -ne 'TERMINADO') {
    if ($isWindows) {
      & taskkill.exe /PID $proc.Id /T /F 2>&1 | Out-Null
    } else {
      # Mata el grupo de procesos que setsid abrio (node + descendientes);
      # si el grupo no existe, detiene al menos el proceso directo.
      $groupArg = '-' + $proc.Id
      & /bin/kill -KILL -- $groupArg 2>$null | Out-Null
      if (-not $proc.HasExited) {
        try { Stop-Process -Id $proc.Id -Force -ErrorAction Stop } catch {}
      }
    }
    Start-Sleep -Seconds 2
    ""
    "ESTADO=$state DURACION_S=$([int]((Get-Date) - $t0).TotalSeconds) LOG=$LogFile"
    "La corrida se suspendio por el guardian; no se reintenta sola. Ultimas lineas:"
    if (Test-Path -LiteralPath $LogFile) {
      Get-Content -Path $LogFile -Encoding UTF8 -Tail 60
    }
    $exitCode = 124
  } else {
    $exitCode = $proc.ExitCode
    ""
    "===== RESUMEN EJECUTADO (duracion $([int]((Get-Date) - $t0).TotalSeconds) s, exit=$exitCode) ====="
    if (Test-Path -LiteralPath $LogFile) {
      Get-Content -Path $LogFile -Encoding UTF8 | Where-Object {
        $_ -match '^  (OK|FAIL) ' -or
        $_ -match '^RESULTADO' -or
        $_ -match '^(Dispositivo|Paquete|URL|Usuario de prueba|Segundo usuario de prueba|Evidencias|Memoria):' -or
        $_ -match '^Supabase observado' -or
        $_ -match '^Escrituras API' -or
        $_ -match '^Intentos POST API' -or
        $_ -match '^Env.os omitidos por idempotencia' -or
        $_ -match '^syncedOps' -or
        $_ -match '^Errores de consola' -or
        $_ -match '^Errores de p.gina' -or
        $_ -match '^Peticiones fallidas' -or
        $_ -match '^Respuestas HTTP' -or
        $_ -match '^(Avisos|Incidencias|Mensajes) de '
      }
    }
    "Log completo: $LogFile"
  }
} finally {
  if (-not $KeepForward) {
    & $adbPath -s $Serial forward --remove "tcp:$cdpPort" 2>&1 | Out-Null
  }
}

exit $exitCode
