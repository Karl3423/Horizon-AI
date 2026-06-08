# Horizon AI — Sandbox Base Image
#
# This image is used by the DockerSandboxProvider to spin up ephemeral
# execution environments. It must be self-contained and reproducible.
#
# Layers are ordered for maximum cache reuse: rarely-changing system
# packages first, then language toolchains, then dev tools.

FROM debian:bookworm-slim AS base

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1 \
    NODE_OPTIONS="--max-old-space-size=2048" \
    HORIZON_SANDBOX=1

# ─── System packages ──────────────────────────────────────────────
RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates curl wget gnupg lsb-release \
        bash coreutils findutils grep sed gawk file unzip zip xz-utils \
        git openssh-client \
        build-essential pkg-config \
        ffmpeg \
        imagemagick \
        libreoffice-core libreoffice-writer libreoffice-calc \
            libreoffice-impress fonts-dejavu fonts-liberation \
        poppler-utils \
        tesseract-ocr tesseract-ocr-eng tesseract-ocr-deu \
        ghostscript \
        libmagic1 \
        sqlite3 \
        jq \
        ripgrep \
        locales \
    && rm -rf /var/lib/apt/lists/*

# ─── Python 3.12 ──────────────────────────────────────────────────
RUN apt-get update && apt-get install -y --no-install-recommends \
        python3 python3-pip python3-venv python3-dev \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3 /usr/local/bin/python

# Core Python libraries: data, ml, audio, web, parsing.
RUN python -m pip install --break-system-packages --upgrade pip setuptools wheel \
    && python -m pip install --break-system-packages \
        numpy==2.* pandas==2.* scipy==1.* \
        matplotlib==3.* seaborn==0.* plotly==5.* \
        pillow==11.* \
        requests==2.* httpx==0.* aiohttp==3.* \
        beautifulsoup4==4.* lxml==5.* \
        pydantic==2.* \
        rich==13.* \
        python-magic==0.* \
        pypdf==5.* python-docx==1.* openpyxl==3.* \
        soundfile==0.* librosa==0.* \
        yt-dlp \
        openai-whisper \
        demucs \
    && python -m pip cache purge

# ─── Node.js 22 ───────────────────────────────────────────────────
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/* \
    && npm install -g pnpm@9 typescript@5 tsx@4

# ─── Playwright (Chromium) for browser tools ──────────────────────
RUN npx -y playwright install --with-deps chromium \
    && rm -rf /root/.npm

# ─── Non-root user ────────────────────────────────────────────────
RUN groupadd --gid 1500 horizon \
    && useradd --uid 1500 --gid horizon --shell /bin/bash --create-home horizon \
    && mkdir -p /workspace /sandbox \
    && chown -R horizon:horizon /workspace /sandbox

USER horizon
WORKDIR /workspace

# Default to a bash shell; agents will exec specific commands.
CMD ["/bin/bash", "-l"]

LABEL org.opencontainers.image.title="horizon-sandbox-base" \
      org.opencontainers.image.description="Horizon AI ephemeral execution sandbox" \
      org.opencontainers.image.vendor="Horizon" \
      org.opencontainers.image.licenses="Proprietary"
