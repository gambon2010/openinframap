# Fork: the app from the drive, on Windows (run-on-windows.bat calls it). Windows can't
# run the app's Linux containers by itself: WSL (Windows' own Linux) is installed from
# the drive, with an Ubuntu of the app's own, and run.sh runs in it as it does on Linux.
# Nothing is downloaded. Written for Windows PowerShell 5.1, which every Windows has.

$ErrorActionPreference = 'Stop'
# wsl.exe writes UTF-16 otherwise, which PowerShell 5.1 reads wrong.
$env:WSL_UTF8 = '1'

$App = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Installers = Join-Path $App 'data\installers\docker\windows'
$Distribution = 'openinframap'
$DistributionFolder = Join-Path $env:LOCALAPPDATA 'openinframap\wsl'
$DriveInLinux = '/mnt/openinframap-drive'
$Url = 'https://localhost:8800'
# Windows' own answer for "done, after a restart" (msiexec, dism).
$RestartNeeded = 3010

function Main {
    Assert-Processor
    if (-not (Test-Wsl)) {
        Install-Wsl
        return
    }
    if (-not (Test-Distribution)) { Add-Distribution }
    $keepAlive = Start-KeepAlive
    try {
        Connect-Drive
        Invoke-App '--yes'
        Start-Process $Url
        Write-Host ''
        Write-Host "The map is open in your browser: $Url"
        Read-Host 'Leave this window open. Press Enter to stop the app, before unplugging the drive'
        Invoke-App 'stop'
        Disconnect-Drive
    }
    finally {
        Stop-Process -Id $keepAlive.Id -ErrorAction SilentlyContinue
    }
}

function Assert-Processor {
    if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') {
        throw "The app on this drive is for Intel and AMD processors; this computer's is $env:PROCESSOR_ARCHITECTURE."
    }
}

# Windows has a wsl.exe that only offers to download WSL: the real one knows --version.
function Test-Wsl {
    if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) { return $false }
    return (Test-Command { wsl.exe --version })
}

# Whether a program succeeds, its output hidden. (With 'Stop', PowerShell 5.1 takes
# anything a program writes to its error output for a failure.)
function Test-Command([scriptblock]$Command) {
    $ErrorActionPreference = 'Continue'
    & $Command *> $null
    return ($LASTEXITCODE -eq 0)
}

function Install-Wsl {
    Write-Host 'Installing WSL, from the drive. Windows asks for your permission twice.'
    $msi = Get-Installer 'wsl.*.x64.msi'
    Invoke-AsAdministrator 'msiexec.exe' "/i `"$msi`" /passive /norestart"
    Invoke-AsAdministrator 'dism.exe' '/online /enable-feature /featurename:VirtualMachinePlatform /all /norestart'
    Write-Host ''
    Write-Host 'WSL is installed. Restart the computer, then double-click run-on-windows.bat again.'
}

function Invoke-AsAdministrator([string]$Program, [string]$Arguments) {
    $process = Start-Process $Program -ArgumentList $Arguments -Verb RunAs -Wait -PassThru
    if ($process.ExitCode -notin 0, $RestartNeeded) {
        throw "$Program failed (code $($process.ExitCode))."
    }
}

# The newest of the drive's installers with a name like this.
function Get-Installer([string]$Pattern) {
    $found = Get-ChildItem -Path $Installers -Filter $Pattern | Sort-Object LastWriteTime | Select-Object -Last 1
    if (-not $found) { throw "$Pattern isn't on the drive ($Installers): prepare it again." }
    return $found.FullName
}

function Test-Distribution {
    return ((wsl.exe --list --quiet) -contains $Distribution)
}

function Add-Distribution {
    Write-Host 'Putting Linux (Ubuntu) on this computer, from the drive...'
    New-Item -ItemType Directory -Force -Path $DistributionFolder | Out-Null
    wsl.exe --import $Distribution $DistributionFolder (Get-Installer 'ubuntu-*.wsl') --version 2
    if ($LASTEXITCODE -ne 0) {
        throw "WSL couldn't start Linux. Restart the computer and try again; if it still fails, turn on virtualization in the computer's BIOS."
    }
}

# WSL stops a Linux nothing on Windows is using, and the app with it: this program,
# doing nothing, keeps it running until the window is closed.
function Start-KeepAlive {
    return Start-Process wsl.exe -ArgumentList "--distribution $Distribution --exec sleep infinity" -WindowStyle Hidden -PassThru
}

# The drive isn't always there in Linux (WSL only shows those plugged in when it
# starts, and not removable ones): shown at a place of our own.
function Connect-Drive {
    $drive = Split-Path -Qualifier $App
    Invoke-Linux mkdir '-p' $DriveInLinux
    Disconnect-Drive
    Invoke-Linux mount '-t' 'drvfs' $drive $DriveInLinux
}

function Disconnect-Drive {
    if (Test-Command { wsl.exe --distribution $Distribution --user root --exec mountpoint $DriveInLinux }) {
        Invoke-Linux umount $DriveInLinux
    }
}

# run.sh in Linux, with these arguments.
function Invoke-App([string]$Argument) {
    $folder = (Split-Path -NoQualifier $App).Replace('\', '/')
    Invoke-Linux bash "$DriveInLinux$folder/scripts/windows/in-wsl.sh" $Argument
}

function Invoke-Linux {
    wsl.exe --distribution $Distribution --user root --exec @args
    if ($LASTEXITCODE -ne 0) { throw "This failed in Linux (see above): $args" }
}

try {
    Main
}
catch {
    Write-Host ''
    Write-Host "ERROR: $_" -ForegroundColor Red
    exit 1
}
