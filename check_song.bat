@echo off
rem Drag a .sng file or a song folder onto this to check it.
py "%~dp0tools\check_song.py" "%~1"
pause
