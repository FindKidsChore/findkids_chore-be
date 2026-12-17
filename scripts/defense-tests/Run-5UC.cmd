@echo off
cd /d "%~dp0\..\.."
node scripts\defense-tests\run-tests.cjs %*
exit /b %errorlevel%
