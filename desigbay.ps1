#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet('Arrancar', 'Detener')]
    [string]$Accion = 'Arrancar',

    [ValidateRange(1, 65535)]
    [int]$Puerto,

    [switch]$RedLocal,
    [switch]$Reconstruir,
    [switch]$SinMenu
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

function Find-Docker {
    param([switch]$PreferDesktop)

    $dockerCommand = Get-Command docker.exe -CommandType Application -ErrorAction SilentlyContinue
    if ($dockerCommand -and -not $PreferDesktop) {
        return $dockerCommand.Source
    }

    foreach ($directory in @("$env:LOCALAPPDATA\Programs\DockerDesktop", "$env:ProgramFiles\Docker\Docker")) {
        $binary = Join-Path $directory 'resources\bin\docker.exe'
        if (Test-Path -LiteralPath $binary -PathType Leaf) {
            return $binary
        }
    }
    if ($dockerCommand) {
        return $dockerCommand.Source
    }
}

function Test-Compose {
    param([string]$DockerPath)

    if (-not $DockerPath) {
        return $false
    }
    $ErrorActionPreference = 'Continue'
    if ($Accion -eq 'Detener') {
        & $DockerPath compose version 2>$null | Out-Null
        return $LASTEXITCODE -eq 0
    }
    $composeHelp = & $DockerPath compose up --help 2>$null
    return ($LASTEXITCODE -eq 0 -and [bool]($composeHelp -match '--wait-timeout'))
}

function Initialize-Wsl {
    $wslCommand = Get-Command wsl.exe -CommandType Application -ErrorAction SilentlyContinue
    if (-not $wslCommand) {
        throw 'Esta versión de Windows no tiene el comando wsl.exe. Consulta https://learn.microsoft.com/windows/wsl/install.'
    }

    $ErrorActionPreference = 'Continue'
    $versionOutput = & $wslCommand.Source --version 2>$null
    $versionLine = ($versionOutput | Select-Object -First 1) -replace "`0", ''
    if ($LASTEXITCODE -eq 0 -and $versionLine -match '(\d+\.\d+\.\d+(?:\.\d+)?)') {
        if ([version]$Matches[1] -ge [version]'2.1.5') {
            return
        }
        $wslAction = '--update'
    } else {
        & $wslCommand.Source --status 2>$null | Out-Null
        $wslAction = if ($LASTEXITCODE -eq 0) { '--update' } else { '--install --no-distribution' }
    }

    if ((Read-Host "Docker Desktop necesita WSL 2. ¿Ejecutar wsl $wslAction con permisos de administrador? [s/N]") -notmatch '^(s|si|sí)$') {
        throw 'Se canceló la configuración de WSL.'
    }

    $setup = Start-Process -FilePath $wslCommand.Source -ArgumentList $wslAction -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
    if ($setup.ExitCode -eq 3010) {
        throw 'WSL requiere reiniciar Windows. Después, vuelve a ejecutar el script.'
    }
    if ($setup.ExitCode -ne 0) {
        throw "La configuración de WSL terminó con el código $($setup.ExitCode)."
    }
}

function New-ProjectEnv {
    param([string]$EnvPath)

    if (Test-Path -LiteralPath $EnvPath -PathType Leaf) {
        return
    }

    $content = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '.env.example'))
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        foreach ($key in @('MYSQL_PASSWORD', 'MYSQL_ROOT_PASSWORD')) {
            $bytes = New-Object byte[] 24
            $random.GetBytes($bytes)
            $password = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
            $content = $content -replace "(?m)^${key}=[^\r\n]*", "$key=$password"
        }
    } finally {
        $random.Dispose()
    }

    $file = [IO.File]::Open($EnvPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
    try {
        $encoded = [Text.Encoding]::UTF8.GetBytes($content)
        $file.Write($encoded, 0, $encoded.Length)
    } finally {
        $file.Dispose()
    }
    Write-Host 'Creado .env con credenciales locales nuevas.'
}

function Get-DockerEngine {
    param([string]$DockerPath)
    $ErrorActionPreference = 'Continue'
    $serverType = & $DockerPath info --format '{{.OSType}}' 2>$null
    if ($LASTEXITCODE -eq 0) {
        return $serverType
    }
}

function Stop-Desigbay {
    param([string]$DockerPath, [string[]]$ComposeArgs)

    & $DockerPath @ComposeArgs down
    if ($LASTEXITCODE -ne 0) {
        throw 'Docker Compose no pudo detener Desigbay.'
    }
    Write-Host 'Desigbay detenido. Se han conservado los volúmenes de datos.'
}

$previousAddress = $env:FRONTEND_BIND_ADDRESS
$previousPort = $env:FRONTEND_PORT

Push-Location -LiteralPath $PSScriptRoot
try {
    $docker = Find-Docker
    if (-not (Test-Compose $docker)) {
        if ($Accion -eq 'Detener') {
            throw 'Docker Compose no está disponible en este equipo.'
        }

        $docker = Find-Docker -PreferDesktop
    }
    if (-not (Test-Compose $docker)) {
        $desktopExists = (Test-Path -LiteralPath "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe") -or
            (Test-Path -LiteralPath "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe")
        $wingetAction = if ($desktopExists) { 'upgrade' } else { 'install' }
        $actionLabel = if ($desktopExists) { 'actualizar' } else { 'instalar' }
        if ((Read-Host "Falta Docker o una versión compatible de Compose. ¿Quieres $actionLabel Docker Desktop con WinGet? [s/N]") -notmatch '^(s|si|sí)$') {
            throw 'Se canceló la configuración de Docker.'
        }

        $winget = Get-Command winget.exe -CommandType Application -ErrorAction SilentlyContinue
        if (-not $winget) {
            throw 'WinGet no está disponible. Instala Docker Desktop desde https://docs.docker.com/desktop/setup/install/windows-install/ y vuelve a ejecutar el script.'
        }

        if (-not $desktopExists) {
            Initialize-Wsl
        }
        & $winget.Source $wingetAction --id Docker.DockerDesktop --exact --source winget --interactive
        if ($LASTEXITCODE -ne 0) {
            throw "WinGet terminó con el código $LASTEXITCODE. Revisa su mensaje y vuelve a ejecutar el script después de completar la instalación, actualización o reinicio."
        }

        $docker = Find-Docker -PreferDesktop
        if (-not (Test-Compose $docker)) {
            throw 'Docker Compose aún no está disponible. Completa el instalador, abre una terminal nueva y vuelve a ejecutar el script.'
        }
    }

    $endpoint = $env:DOCKER_HOST
    if (-not $endpoint -or $env:DOCKER_CONTEXT) {
        $endpoint = & $docker context inspect --format '{{.Endpoints.docker.Host}}'
        if ($LASTEXITCODE -ne 0) {
            throw 'No se pudo identificar el contexto de Docker.'
        }
    }
    if ($endpoint -notmatch '^npipe:' -and $endpoint -notmatch '^tcp://(localhost|127\.0\.0\.1|\[::1\]):') {
        throw 'Selecciona un contexto de Docker local en Windows antes de ejecutar el script.'
    }

    $engine = Get-DockerEngine $docker
    if (-not $engine -and $Accion -eq 'Arrancar') {
        Write-Host 'Iniciando Docker Desktop. Si es el primer arranque, completa sus avisos.'
        # Las versiones anteriores de Docker Desktop pueden no tener el comando desktop start.
        $desktop = Join-Path (Split-Path (Split-Path $docker)) 'Docker Desktop.exe'
        & $docker desktop start --detach
        if ($LASTEXITCODE -ne 0 -and (Test-Path -LiteralPath $desktop -PathType Leaf)) {
            Start-Process -FilePath $desktop -WindowStyle Hidden
        }

        $deadline = (Get-Date).AddMinutes(3)
        do {
            Start-Sleep -Seconds 3
            $engine = Get-DockerEngine $docker
        } until ($engine -or (Get-Date) -ge $deadline)
    }
    if (-not $engine) {
        throw 'No se pudo conectar con Docker Desktop. Ábrelo, revisa los mensajes de WSL o permisos y vuelve a ejecutar el script.'
    }
    if ($engine -ne 'linux') {
        throw 'Desigbay requiere contenedores Linux. En Docker Desktop, selecciona el motor Linux y vuelve a ejecutar el script.'
    }

    $envPath = Join-Path $PSScriptRoot '.env'
    $compose = @('compose', '--env-file', $envPath, '-f', (Join-Path $PSScriptRoot 'apps\docker-compose.yml'))
    if ($Accion -eq 'Detener') {
        if (-not (Test-Path -LiteralPath $envPath -PathType Leaf)) {
            throw 'Falta .env. Restáuralo para detener el proyecto con su configuración original.'
        }
        Stop-Desigbay $docker $compose
        return
    }

    New-ProjectEnv $envPath
    $env:FRONTEND_BIND_ADDRESS = '127.0.0.1'
    if ($RedLocal) {
        $adapter = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | Select-Object -First 1
        $address = $adapter.IPv4Address | Select-Object -First 1 -ExpandProperty IPAddress
        if (-not $address) {
            throw 'No se encontró una dirección IPv4 en la red local.'
        }
        $env:FRONTEND_BIND_ADDRESS = $address
    }
    if ($PSBoundParameters.ContainsKey('Puerto')) {
        $env:FRONTEND_PORT = [string]$Puerto
    }

    $up = @('up', '--wait', '--wait-timeout', '240')
    if ($Reconstruir) {
        $up += '--build'
    }
    Write-Host 'Arrancando Desigbay. La primera vez Docker descargará y construirá las imágenes necesarias.'
    & $docker @compose @up
    if ($LASTEXITCODE -ne 0) {
        & $docker @compose ps -a
        throw 'Desigbay no pudo arrancar. Revisa los errores de Docker Compose y vuelve a intentarlo.'
    }

    $published = & $docker @compose port frontend 80
    if ($LASTEXITCODE -ne 0 -or -not $published) {
        throw 'Los servicios están en marcha, pero Docker no devolvió la dirección del frontend.'
    }
    Write-Host "Desigbay disponible en http://$published"
    if ($SinMenu) {
        Write-Host 'Para pararlo desde la raíz del proyecto, ejecuta .\desigbay.cmd Detener'
        return
    }

    while ($true) {
        Write-Host ''
        Write-Host '1. Detener Desigbay'
        Write-Host '0. Salir del menú y dejar Desigbay funcionando'
        $option = Read-Host 'Opción'
        if ($null -eq $option -or $option.Trim() -eq '0') {
            return
        }
        if ($option.Trim() -ne '1') {
            Write-Host 'Introduce 1 o 0.'
            continue
        }

        $confirmation = [string](Read-Host '¿Quieres detener todos los servicios de Desigbay? [sí/No]')
        if ($confirmation.Trim() -notmatch '^(s|si|sí)$') {
            Write-Host 'Desigbay sigue funcionando.'
            continue
        }
        try {
            Stop-Desigbay $docker $compose
            return
        } catch {
            Write-Warning $_.Exception.Message
        }
    }
} finally {
    $env:FRONTEND_BIND_ADDRESS = $previousAddress
    $env:FRONTEND_PORT = $previousPort
    Pop-Location
}
