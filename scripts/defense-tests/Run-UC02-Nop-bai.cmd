@echo off
call "%~dp0Run-5UC.cmd" --integration-only --uc=SUB
set "TEST_EXIT=%errorlevel%"
pause
exit /b %TEST_EXIT%
