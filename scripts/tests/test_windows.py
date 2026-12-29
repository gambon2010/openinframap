"""scripts/windows/run.ps1, the app's launcher on Windows, run by PowerShell with
Windows' own programs replaced by functions that say how they're called. Skipped
where PowerShell isn't installed (GitHub's Linux machines have it)."""

import shutil
import subprocess
from pathlib import Path

import pytest

RUN = Path(__file__).resolve().parents[1] / "windows" / "run.ps1"

pytestmark = pytest.mark.skipif(not shutil.which("pwsh"), reason="needs PowerShell")

# What Windows would answer: $wslThere, $linuxThere. PowerShell calls a function
# before a program of the same name.
FAKE_WINDOWS = r"""
$env:PROCESSOR_ARCHITECTURE = 'AMD64'
$env:LOCALAPPDATA = '{folder}'
function Get-Command {{ $true }}
function Split-Path($Path, [switch]$Qualifier, [switch]$NoQualifier) {{
    if ($Qualifier) {{ 'E:' }} else {{ '\openinframap' }}
}}
function Get-ChildItem($Path, $Filter) {{ [pscustomobject]@{{ FullName = "<$Filter>"; LastWriteTime = 1 }} }}
function Start-Process($Program, $ArgumentList, $Verb, $WindowStyle, [switch]$Wait, [switch]$PassThru) {{
    Write-Host "START $Program $ArgumentList"
    [pscustomobject]@{{ ExitCode = 0; Id = 0 }}
}}
function Stop-Process {{ }}
function Read-Host($Prompt) {{ Write-Host 'ENTER' }}
function wsl.exe {{
    Write-Host "WSL $args"
    $global:LASTEXITCODE = 0
    if ($args -contains '--version' -and -not ${wsl}) {{ $global:LASTEXITCODE = 1 }}
    if ($args -contains '--list' -and ${linux}) {{ 'openinframap' }}
}}
. '{script}'
"""


def launch(tmp_path: Path, *, wsl: bool, linux: bool) -> list[str]:
    script = tmp_path / "test.ps1"
    script.write_text(
        FAKE_WINDOWS.format(
            folder=tmp_path,
            script=RUN,
            wsl=str(wsl).lower(),
            linux=str(linux).lower(),
        )
    )
    result = subprocess.run(
        ["pwsh", "-NoProfile", "-File", str(script)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    return result.stdout.splitlines()


def test_without_wsl_it_is_installed_and_a_restart_asked(tmp_path):
    said = launch(tmp_path, wsl=False, linux=False)
    assert 'START msiexec.exe /i "<wsl.*.x64.msi>" /passive /norestart' in said
    assert any("VirtualMachinePlatform" in line for line in said)
    assert any("Restart the computer" in line for line in said)
    assert not any("--import" in line for line in said)


def test_the_first_start_puts_linux_there_then_runs_the_app(tmp_path):
    said = launch(tmp_path, wsl=True, linux=False)
    calls = [line for line in said if line.startswith(("WSL", "START", "ENTER"))]
    order = [
        "--import openinframap",
        "sleep infinity",
        "mount -t drvfs E: /mnt/openinframap-drive",
        "/mnt/openinframap-drive/openinframap/scripts/windows/in-wsl.sh --yes",
        "START https://localhost:8800",
        "ENTER",
        "in-wsl.sh stop",
        "umount /mnt/openinframap-drive",
    ]
    places = [max(i for i, call in enumerate(calls) if text in call) for text in order]
    assert places == sorted(places)


def test_the_next_starts_keep_its_linux(tmp_path):
    said = launch(tmp_path, wsl=True, linux=True)
    assert not any("--import" in line for line in said)
    assert any("in-wsl.sh --yes" in line for line in said)
