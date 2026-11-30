@echo off
setlocal
cd /d %~dp0..
if not exist docs\checks mkdir docs\checks
set SUMMARY=docs\checks\00-run-summary.log
set PORT=5296
echo # run-checks summary (cmd /c scripts\run-checks.cmd) > %SUMMARY%
echo # self-contained: starts its own static server on port 5296, kills it at the end >> %SUMMARY%
call npx tsc --noEmit > docs\checks\01-typecheck.log 2>&1
set TC=%ERRORLEVEL%
echo tsc --noEmit EXIT=%TC% >> %SUMMARY%
call npx vitest run > docs\checks\02-tests.log 2>&1
set VT=%ERRORLEVEL%
echo vitest run EXIT=%VT% >> %SUMMARY%
call npx vite build > docs\checks\03-build.log 2>&1
set BD=%ERRORLEVEL%
echo vite build EXIT=%BD% >> %SUMMARY%
start "kb-1966-serve" /b cmd /c "set PORT=5296&& node scripts\serve.mjs > NUL 2>&1"
powershell -NoProfile -Command "Start-Sleep -Seconds 3" > NUL 2>&1
call node scripts\screenshot.mjs > docs\checks\04-shots.log 2>&1
set SH=%ERRORLEVEL%
echo screenshot EXIT=%SH% >> %SUMMARY%
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetTCPConnection -LocalPort 5296 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }" > NUL 2>&1
call node scripts\evidence-logs.mjs > docs\checks\05-evidence-logs.log 2>&1
set EV=%ERRORLEVEL%
echo evidence-logs EXIT=%EV% >> %SUMMARY%
findstr /C:"Test Files" /C:"Tests " docs\checks\02-tests.log >> %SUMMARY%
findstr /C:"TOTAL SHOTS" /C:"CONSOLE ERRORS" docs\checks\04-shots.log >> %SUMMARY%
findstr /C:"WROTE" docs\checks\05-evidence-logs.log >> %SUMMARY%
echo done TC=%TC% VT=%VT% BD=%BD% SH=%SH% EV=%EV%
endlocal
