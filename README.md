<div align="center">
  <img src="icon.svg" alt="Anish Studio Logo" width="88" height="88" />
  <h1>Anish Studio</h1>
  <p><strong>48 kHz Hardware Audio Workstation for Indian Classical &amp; Acoustic Musicians</strong></p>

  <p>
    <a href="https://anish-studio.pages.dev"><img src="https://img.shields.io/badge/LIVE_WEB_APP-anish--studio.pages.dev-38bdf8?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Live Web App" /></a>
    <a href="../../releases/latest"><img src="https://img.shields.io/badge/WINDOWS-Anish--Studio--Windows.exe-0078d4?style=for-the-badge&logo=windows&logoColor=white" alt="Windows Download" /></a>
    <a href="../../releases/latest"><img src="https://img.shields.io/badge/ANDROID-Anish--Studio--Android.apk-3ddc84?style=for-the-badge&logo=android&logoColor=black" alt="Android Download" /></a>
  </p>
  <p>
    <a href="https://youtube.com/@anishlokhande11"><img src="https://img.shields.io/badge/YouTube-@anishlokhande11-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="YouTube" /></a>
    <a href="https://www.instagram.com/anish_flute?lqvp=YWpkNnF4aDRtMzhx"><img src="https://img.shields.io/badge/Instagram-@anish__flute-E4405F?style=for-the-badge&logo=instagram&logoColor=white" alt="Instagram" /></a>
  </p>
</div>

---

## Overview

**Anish Studio** is a zero-dependency Digital Audio Workstation crafted for **Bansuri**, **Vocals**, **12-Scale Tanpura Drone (`440 Hz / 432 Hz`)**, **25-Taal Real Acoustic Tabla (with pitch-preserved WSOLA tempo scaling)**, **YouTube Karaoke Overdubbing**, **4-Band Parametric EQ**, **Studio Compressor**, **Stereo Analog Delay**, **5 Convolver Reverbs**, and **Lossless 16/24-bit WAV Export**.

### Platforms & Downloads

- **Live Web App:** [https://anish-studio.pages.dev](https://anish-studio.pages.dev) — Runs 100% client-side over HTTPS and offline via Service Worker.
- **Windows Desktop (`Anish-Studio-Windows.exe`):** [Download Latest Release](../../releases/latest) — Includes the bundled `studio_server.py` companion backend for one-click `yt-dlp` YouTube Karaoke audio + 480p lyrics video extraction and offline Master Mix WAV export.
- **Android APK (`Anish-Studio-Android.apk`):** [Download Latest Release](../../releases/latest) — Native Capacitor app (`com.anish.studio`) with `RECORD_AUDIO`, `WAKE_LOCK`, and responsive portrait/landscape ergonomics.

---

## 👨‍💻 Created By Anish Lokhande

Student, musician, and Indian Bamboo Flute (Bansuri) player from Mumbai who built **Anish Studio** out of curiosity to blend Indian classical music with modern audio engineering.

- **Live Web App:** [https://anish-studio.pages.dev](https://anish-studio.pages.dev)
- **YouTube (`@anishlokhande11`):** [https://youtube.com/@anishlokhande11](https://youtube.com/@anishlokhande11)
- **Instagram (`@anish_flute`):** [https://www.instagram.com/anish_flute?lqvp=YWpkNnF4aDRtMzhx](https://www.instagram.com/anish_flute?lqvp=YWpkNnF4aDRtMzhx)
- **Downloads (Windows & Android):** [GitHub Releases](../../releases/latest)

---

## Local Development

```bash
# Build static dist/ bundle
node scripts/build-dist.mjs

# Start local companion server (with yt-dlp YouTube extraction)
python studio_server.py --host 127.0.0.1 --port 8765
```
