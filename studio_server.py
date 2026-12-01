#!/usr/bin/env python3
"""
Lightweight local companion server for Studio DAW.
Serves static Studio files and exposes /api/youtube-audio?url=... using yt-dlp
so Track 1 (Karaoke) can load stereo YouTube audio directly into Web Audio.
"""

import argparse
import hashlib
import http.server
import json
import mimetypes
import os
import re
import shutil
import socketserver
import subprocess
import sys
import tempfile
import urllib.parse
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
VIDEO_CACHE_DIR = Path(tempfile.gettempdir()) / "studio_yt_video_cache"
VIDEO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
YT_URL_RE = re.compile(
    r"^https?://(www\.|m\.|music\.)?(youtube\.com|youtu\.be)/.+",
    re.IGNORECASE,
)


def find_ytdlp_cmd():
    """Return command prefix to invoke yt-dlp, or None if unavailable."""
    exe = shutil.which("yt-dlp")
    if exe:
        return [exe]
    try:
        res = subprocess.run(
            [sys.executable, "-m", "yt_dlp", "--version"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        if res.returncode == 0:
            return [sys.executable, "-m", "yt_dlp"]
    except Exception:
        pass
    return None


class StudioRequestHandler(http.server.SimpleHTTPRequestHandler):
    web_dir = str(ROOT_DIR)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=self.web_dir, **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Expose-Headers", "X-Track-Title")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def send_json(self, status_code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/health":
            self.handle_health()
            return
        if parsed.path == "/api/youtube-audio":
            self.handle_youtube_audio(parsed.query)
            return
        if parsed.path == "/api/youtube-video":
            self.handle_youtube_video(parsed.query)
            return
        super().do_GET()

    def handle_health(self):
        ytdlp = find_ytdlp_cmd() is not None
        ffmpeg = shutil.which("ffmpeg") is not None
        self.send_json(200, {"ok": True, "ytdlp": ytdlp, "ffmpeg": ffmpeg})

    def handle_youtube_audio(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        yt_url = (params.get("url") or [""])[0].strip()
        if not yt_url or not YT_URL_RE.match(yt_url):
            self.send_json(400, {"error": "Invalid or missing YouTube URL."})
            return

        ytdlp_cmd = find_ytdlp_cmd()
        if not ytdlp_cmd:
            self.send_json(
                501,
                {
                    "error": "yt-dlp is not installed. Run: pip install yt-dlp",
                    "installHint": "pip install yt-dlp",
                },
            )
            return

        has_ffmpeg = shutil.which("ffmpeg") is not None

        with tempfile.TemporaryDirectory(prefix="studio_yt_") as tmpdir:
            out_tmpl = os.path.join(tmpdir, "track.%(ext)s")
            cmd = list(ytdlp_cmd) + [
                "--no-playlist",
                "--no-warnings",
                "--print",
                "after_move:title:%(title)s",
                "-o",
                out_tmpl,
            ]
            if has_ffmpeg:
                cmd += ["-f", "bestaudio/best", "-x", "--audio-format", "m4a", "--audio-quality", "0"]
            else:
                cmd += ["-f", "bestaudio[ext=m4a]/bestaudio/best"]
            cmd.append(yt_url)

            try:
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            except subprocess.TimeoutExpired:
                self.send_json(504, {"error": "Timed out while extracting YouTube audio."})
                return
            except Exception as exc:
                self.send_json(500, {"error": f"Failed to run yt-dlp: {exc}"})
                return

            if proc.returncode != 0:
                err_line = (proc.stderr or proc.stdout or "yt-dlp failed").strip().splitlines()[-1]
                self.send_json(502, {"error": err_line})
                return

            title = "YouTube Karaoke"
            for line in (proc.stdout or "").splitlines():
                if line.startswith("title:"):
                    title = line[6:].strip() or title

            files = [p for p in Path(tmpdir).iterdir() if p.is_file() and p.name.startswith("track.")]
            if not files:
                self.send_json(500, {"error": "No audio file produced by yt-dlp."})
                return

            audio_path = files[0]
            ctype, _ = mimetypes.guess_type(str(audio_path))
            if not ctype:
                ctype = "audio/mp4" if audio_path.suffix == ".m4a" else "application/octet-stream"

            data = audio_path.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("X-Track-Title", urllib.parse.quote(title))
            self.end_headers()
            self.wfile.write(data)

    def handle_youtube_video(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        yt_url = (params.get("url") or [""])[0].strip()
        if not yt_url or not YT_URL_RE.match(yt_url):
            self.send_json(400, {"error": "Invalid or missing YouTube URL."})
            return

        ytdlp_cmd = find_ytdlp_cmd()
        if not ytdlp_cmd:
            self.send_json(501, {"error": "yt-dlp is not installed. Run: pip install yt-dlp"})
            return

        url_hash = hashlib.sha256(yt_url.encode("utf-8")).hexdigest()[:16]
        cached_mp4 = VIDEO_CACHE_DIR / f"{url_hash}.mp4"

        if not cached_mp4.exists() or cached_mp4.stat().st_size == 0:
            has_ffmpeg = shutil.which("ffmpeg") is not None
            out_tmpl = str(VIDEO_CACHE_DIR / f"{url_hash}.%(ext)s")
            fmt = (
                "best[height<=480][ext=mp4]/bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best"
                if has_ffmpeg
                else "best[height<=480][ext=mp4]/best[ext=mp4]/best"
            )
            cmd = list(ytdlp_cmd) + [
                "--no-playlist",
                "--no-warnings",
                "-f",
                fmt,
                "-o",
                out_tmpl,
            ]
            if has_ffmpeg:
                cmd += ["--merge-output-format", "mp4"]
            cmd.append(yt_url)

            try:
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
            except subprocess.TimeoutExpired:
                self.send_json(504, {"error": "Timed out while downloading YouTube video."})
                return
            except Exception as exc:
                self.send_json(500, {"error": f"Failed to run yt-dlp: {exc}"})
                return

            if proc.returncode != 0:
                err_line = (proc.stderr or proc.stdout or "yt-dlp video failed").strip().splitlines()[-1]
                self.send_json(502, {"error": err_line})
                return

            candidates = [
                p for p in VIDEO_CACHE_DIR.iterdir()
                if p.is_file() and p.name.startswith(url_hash + ".") and not p.name.endswith(".part")
            ]
            if not candidates:
                self.send_json(500, {"error": "No video file produced by yt-dlp."})
                return
            video_path = candidates[0]
        else:
            video_path = cached_mp4

        self.stream_file_with_range(video_path)

    def stream_file_with_range(self, file_path):
        total_size = file_path.stat().st_size
        ctype, _ = mimetypes.guess_type(str(file_path))
        if not ctype:
            ctype = "video/mp4"

        range_hdr = self.headers.get("Range")
        start = 0
        end = total_size - 1
        status = 200

        if range_hdr:
            m = re.match(r"bytes=(\d*)-(\d*)", range_hdr.strip())
            if m:
                if m.group(1):
                    start = int(m.group(1))
                if m.group(2):
                    end = min(total_size - 1, int(m.group(2)))
                if start >= total_size or start > end:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{total_size}")
                    self.end_headers()
                    return
                status = 206

        length = end - start + 1
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{total_size}")
        self.end_headers()

        try:
            with open(file_path, "rb") as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = f.read(min(65536, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def main():
    parser = argparse.ArgumentParser(description="Studio DAW Companion Server")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8765, help="Bind port (default: 8765)")
    parser.add_argument("--dir", default=str(ROOT_DIR), help="Static web root directory")
    args = parser.parse_args()
    StudioRequestHandler.web_dir = str(Path(args.dir).resolve())

    ytdlp_ok = find_ytdlp_cmd() is not None
    ffmpeg_ok = shutil.which("ffmpeg") is not None
    print(f"Studio DAW server running at http://{args.host}:{args.port}/")
    print(f"  yt-dlp: {'OK' if ytdlp_ok else 'NOT FOUND (pip install yt-dlp)'}")
    print(f"  ffmpeg: {'OK' if ffmpeg_ok else 'NOT FOUND (optional, m4a direct fallback active)'}")

    server = ThreadingHTTPServer((args.host, args.port), StudioRequestHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Studio DAW server.")
        server.server_close()


if __name__ == "__main__":
    main()
