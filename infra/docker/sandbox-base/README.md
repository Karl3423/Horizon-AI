# Horizon Sandbox Base Image

Build once, reuse for every task execution.

```bash
docker build -t horizon-sandbox-base:latest infra/docker/sandbox-base
```

Contains: Python 3.12, Node.js 22, FFmpeg, ImageMagick, LibreOffice,
Tesseract OCR, Poppler, yt-dlp, Whisper, Demucs, Playwright (Chromium),
and core libraries for data, ML, audio, web parsing.

Containers are started by `DockerSandboxProvider` with:
- `ReadonlyRootfs: true`
- ephemeral `/workspace` mount
- per-tool resource limits and network profile
- `AutoRemove: true`
