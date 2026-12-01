@echo off
setlocal
cd /d "%~dp0"

title Studio DAW // 48 kHz Workstation

where python >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Python 3 is not installed or not on PATH.
  echo Install Python 3 from https://www.python.org/ and try again.
  pause
  exit /b 1
)

python -c "import yt_dlp" >nul 2>&1
if errorlevel 1 (
  where yt-dlp >nul 2>&1
  if errorlevel 1 (
    echo Installing yt-dlp for YouTube Karaoke extraction...
    python -m pip install --upgrade yt-dlp
    if errorlevel 1 (
      echo [WARN] Could not auto-install yt-dlp. Local file loading and embed fallback still work.
    )
  )
)

echo Starting Studio DAW server at http://127.0.0.1:8765 ...
start "" "http://127.0.0.1:8765"
python studio_server.py --host 127.0.0.1 --port 8765

pause
