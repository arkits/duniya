@echo off
setlocal
pushd "%~dp0.."
node -e "const fs=require('node:fs');try{const f=fs.openSync('Unreal/Content/MumbaiData/Mumbai.bin','r'),b=Buffer.alloc(4);fs.readSync(f,b);fs.closeSync(f);process.exitCode=Number(b.readUInt32LE()!==0x4d554d39)}catch{process.exitCode=1}"
if errorlevel 1 (
    if not exist "node_modules\three" call npm.cmd ci --ignore-scripts --no-fund --no-audit
    if not exist "Unreal\Tools\node_modules\@napi-rs\canvas" call npm.cmd ci --prefix Unreal\Tools --no-fund --no-audit
    node Unreal\Tools\export-mumbai.mjs
    if errorlevel 1 (
        pause
        exit /b 1
    )
)
popd
if not defined UE_ROOT for /f "tokens=2,*" %%A in ('reg query "HKCU\Software\Epic Games\Unreal Engine\Builds" /v 5.9 2^>nul') do set "UE_ROOT=%%B"
if not defined UE_ROOT set "UE_ROOT=%ProgramFiles%\Epic Games\UE_5.9"
if not exist "%UE_ROOT%\Engine\Binaries\Win64\UnrealEditor.exe" (
    echo Set UE_ROOT to your Unreal Engine 5.9 folder.
    pause
    exit /b 1
)
call "%UE_ROOT%\Engine\Build\BatchFiles\Build.bat" DuniyaEditor Win64 Development -Project="%~dp0Duniya.uproject" -WaitMutex -NoHotReloadFromIDE
if errorlevel 1 (
    pause
    exit /b 1
)
start "Duniya" "%UE_ROOT%\Engine\Binaries\Win64\UnrealEditor.exe" "%~dp0Duniya.uproject" -game -windowed -ResX=1600 -ResY=900 -nosplash -NoLiveCoding -ModelContextProtocolPort=0
