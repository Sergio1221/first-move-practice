@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || goto :failed
if not exist "server.py" goto :incomplete
if not exist "shop\schema.sql" goto :incomplete
if not exist "data\catalog.json" goto :incomplete
if not exist "index.html" goto :incomplete

set "PYTHON_MANAGER_AUTOMATIC_INSTALL=false"
set "FM_CHECK=import sqlite3, sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)"
set "FM_ARCH=%PROCESSOR_ARCHITECTURE%"
if defined PROCESSOR_ARCHITEW6432 set "FM_ARCH=%PROCESSOR_ARCHITEW6432%"
set "FM_VERSION=3.14.9"
set "FM_ARCHIVE=amd64"
set "FM_SHA256=3c01d7cfc666f746a6f064f60fb2156ab0ec464d3d738ab796371a46a9bb24a2"
if /i "%FM_ARCH%"=="ARM64" (
    set "FM_ARCHIVE=arm64"
    set "FM_SHA256=a8212664f7622ebc0cb0f9a42d7beee36cebedab97ff47c6bba668cfd85b676d"
)
if /i "%FM_ARCH%"=="x86" (
    set "FM_ARCHIVE=win32"
    set "FM_SHA256=812d1d1f23016ac72752f5c5ee67ffc86252507ff21405554f21e03cbe2ee6ee"
)
set "FM_RUNTIME=%LOCALAPPDATA%\FirstMovePP\python-%FM_VERSION%-%FM_ARCHIVE%"
set "FM_URL=https://www.python.org/ftp/python/%FM_VERSION%/python-%FM_VERSION%-embeddable-%FM_ARCHIVE%.zip"

if exist "%FM_RUNTIME%\python.exe" (
    "%FM_RUNTIME%\python.exe" -I -c "%FM_CHECK%" >nul 2>nul
    if not errorlevel 1 goto :portable
)
where py.exe >nul 2>nul
if not errorlevel 1 (
    py -3 -I -c "%FM_CHECK%" >nul 2>nul
    if not errorlevel 1 goto :launcher
)
for /f "delims=" %%P in ('where python.exe 2^>nul ^| findstr /v /i /c:"WindowsApps"') do (
    "%%P" -I -c "%FM_CHECK%" >nul 2>nul
    if not errorlevel 1 (
        set "FM_PYTHON=%%P"
        goto :installed
    )
)

echo Python was not found. Downloading the official portable runtime ^(first run only^)...
powershell.exe -NoLogo -NoProfile -NonInteractive -Command ^
    "$ErrorActionPreference = 'Stop'; [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12;" ^
    "$destination = $env:FM_RUNTIME; $folder = Split-Path -Parent $destination;" ^
    "$stage = Join-Path $folder ([guid]::NewGuid().ToString('N'));" ^
    "try { $null = New-Item -ItemType Directory -Path $stage -Force;" ^
    "  $zip = Join-Path $stage 'python.zip'; $runtime = Join-Path $stage 'runtime';" ^
    "  Invoke-WebRequest -UseBasicParsing -Uri $env:FM_URL -OutFile $zip -TimeoutSec 120;" ^
    "  if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ine $env:FM_SHA256) { throw 'Python download checksum mismatch.' };" ^
    "  Expand-Archive -LiteralPath $zip -DestinationPath $runtime;" ^
    "  & (Join-Path $runtime 'python.exe') -I -c 'import sqlite3';" ^
    "  if ($LASTEXITCODE -ne 0) { throw 'The portable Python did not start.' };" ^
    "  if (Test-Path -LiteralPath $destination) {" ^
    "    $existing = Join-Path $destination 'python.exe';" ^
    "    if (Test-Path -LiteralPath $existing) { & $existing -I -c 'import sqlite3'; if ($LASTEXITCODE -eq 0) { exit 0 } };" ^
    "    [IO.Directory]::Move($destination, $destination + '.backup-' + [guid]::NewGuid().ToString('N'));" ^
    "  };" ^
    "  [IO.Directory]::Move($runtime, $destination);" ^
    "} finally { if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force } }"

if exist "%FM_RUNTIME%\python.exe" (
    "%FM_RUNTIME%\python.exe" -I -c "%FM_CHECK%" >nul 2>nul
    if not errorlevel 1 goto :portable
)
echo Could not prepare Python. Check the message above or install Python 3.10 or later from python.org.
goto :failed

:portable
"%FM_RUNTIME%\python.exe" -I server.py --port 0 --open
goto :done
:launcher
py -3 -I server.py --port 0 --open
goto :done
:installed
"%FM_PYTHON%" -I server.py --port 0 --open
goto :done

:incomplete
echo Project files are missing. Extract the entire ZIP, then run this file in the extracted folder.
goto :failed
:done
if errorlevel 1 goto :failed
popd
exit /b 0
:failed
echo The shop could not start. The reason is shown above.
pause
exit /b 1
