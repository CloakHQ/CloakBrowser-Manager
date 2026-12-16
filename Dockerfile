# CN fork of CloakBrowser-Manager.
# Differences from upstream:
#   * base images / npm / pip / apt can be pointed at mirrors (CN-friendly)
#   * the stealth Chromium cache lives on the /data volume (seeded by
#     scripts/fetch-binary.sh), so the container never reaches cloakbrowser.dev
#   * entrypoint.sh seeds the data dir and keeps /opt read-only

ARG NODE_IMAGE=docker.m.daocloud.io/library/node:24.22.2-slim
ARG PYTHON_IMAGE=docker.m.daocloud.io/library/python:3.12-slim

# Stage 1: Build React frontend
FROM ${NODE_IMAGE} AS frontend-builder
ARG NPM_REGISTRY=https://registry.npmmirror.com
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm config set registry "$NPM_REGISTRY" && npm ci --ignore-scripts
COPY frontend/ ./
RUN npm run build

# (Binary is NOT baked: it lives on the /data volume. See scripts/fetch-binary.sh.)

# Stage 3: Production image
FROM ${PYTHON_IMAGE}
ARG TARGETARCH
ARG PIP_INDEX_URL=https://mirrors.aliyun.com/pypi/simple
ARG APT_MIRROR=https://mirrors.aliyun.com/debian
ARG APT_SECURITY_MIRROR=https://mirrors.aliyun.com/debian-security

# Point apt at the mirror before the first update.
RUN if [ -n "$APT_MIRROR" ]; then \
      find /etc/apt \( -name '*.list' -o -name '*.sources' \) -exec sed -i \
        -e "s|http://deb.debian.org/debian-security|$APT_SECURITY_MIRROR|g" \
        -e "s|http://security.debian.org/debian-security|$APT_SECURITY_MIRROR|g" \
        -e "s|http://deb.debian.org/debian|$APT_MIRROR|g" {} + ; \
    fi

# Locks: every Python package is pinned to an exact version.
COPY packaging/requirements-build-lock.txt /tmp/requirements-build-lock.txt
RUN python -m pip install --no-cache-dir -i "$PIP_INDEX_URL" --only-binary :all: -r /tmp/requirements-build-lock.txt

# Chromium system deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 \
    libdbus-1-3 libdrm2 libxkbcommon0 libatspi2.0-0 libxcomposite1 \
    libxdamage1 libxfixes3 libxrandr2 libgbm1 libpango-1.0-0 \
    libcairo2 libasound2 libx11-xcb1 libfontconfig1 libx11-6 \
    libxcb1 libxext6 libxshmfence1 \
    libglib2.0-0 libgtk-3-0 libpangocairo-1.0-0 libcairo-gobject2 \
    libgdk-pixbuf-2.0-0 libxss1 libxtst6 fonts-liberation \
    fonts-noto-cjk fonts-wqy-zenhei \
    fonts-noto-core fonts-noto-ui-core fonts-noto-mono \
    fonts-dejavu-core fonts-dejavu-extra fonts-dejavu-mono \
    fonts-crosextra-carlito fonts-crosextra-caladea \
    fonts-roboto \
    libgl1-mesa-dri libegl-mesa0 \
    procps wget ca-certificates xclip \
    && rm -rf /var/lib/apt/lists/*

# Windows core fonts (Arial, Times New Roman, Verdana, etc.)
RUN echo "deb http://deb.debian.org/debian trixie contrib" >> /etc/apt/sources.list.d/contrib.list \
    && if [ -n "$APT_MIRROR" ]; then \
         find /etc/apt \( -name '*.list' -o -name '*.sources' \) -exec sed -i \
           -e "s|http://deb.debian.org/debian-security|$APT_SECURITY_MIRROR|g" \
           -e "s|http://security.debian.org/debian-security|$APT_SECURITY_MIRROR|g" \
           -e "s|http://deb.debian.org/debian|$APT_MIRROR|g" {} + ; \
       fi \
    && echo "ttf-mscorefonts-installer msttcorefonts/accepted-mscorefonts-eula select true" | debconf-set-selections \
    && apt-get update && apt-get install -y --no-install-recommends ttf-mscorefonts-installer \
    && rm -rf /var/lib/apt/lists/*

# Windows proprietary fonts (Segoe UI, Calibri, Marlett, MS Gothic, Franklin Gothic,
# Consolas, SimSun, Microsoft YaHei, etc.) fetched at build time from upstream
# font packages. Internal use only — these are Microsoft-licensed fonts, do not
# redistribute publicly. The 113MB binary archive is intentionally NOT committed;
# the Dockerfile pulls and extracts the source packages below.
ARG FONT_PROXY=""
RUN apt-get update && apt-get install -y --no-install-recommends zstd binutils unzip wget \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /tmp/fonts/win11 /tmp/fonts/win10 /usr/share/fonts/truetype/win \
    && cd /tmp/fonts \
    && export https_proxy="$FONT_PROXY" http_proxy="$FONT_PROXY" \
    && wget -q -O win11.deb "https://raw.githubusercontent.com/ykla/ttf-mswin11-zh-deb/main/ttf-ms-win11-zh_24H2_all.deb" \
    && wget -q -O win10.pkg.tar.zst "https://raw.githubusercontent.com/fphoenix88888/ttf-mswin10-arch/master/ttf-ms-win10-10.0.19043.1055-1-any.pkg.tar.zst" \
    && wget -q -O win10-jp.pkg.tar.zst "https://raw.githubusercontent.com/fphoenix88888/ttf-mswin10-arch/master/ttf-ms-win10-japanese-10.0.19043.1055-1-any.pkg.tar.zst" \
    && dpkg-deb -x win11.deb win11 \
    && zstd -d -f -q win10.pkg.tar.zst -o win10.tar \
    && zstd -d -f -q win10-jp.pkg.tar.zst -o win10-jp.tar \
    && tar -xf win10.tar -C win10 \
    && tar -xf win10-jp.tar -C win10 \
    && find win11 win10 -type f \( -iname "*.ttf" -o -iname "*.ttc" \) -exec cp {} /usr/share/fonts/truetype/win/ \; \
    && fc-cache -f \
    && cd / && rm -rf /tmp/fonts

# Install KasmVNC (auto-selects amd64 or arm64 based on build platform)
RUN wget -q https://github.com/kasmtech/KasmVNC/releases/download/v1.3.3/kasmvncserver_bookworm_1.3.3_${TARGETARCH}.deb \
    && apt-get update && apt-get install -y -f ./kasmvncserver_bookworm_1.3.3_${TARGETARCH}.deb \
    && rm kasmvncserver_bookworm_1.3.3_${TARGETARCH}.deb \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Python deps from the lock (proxy-tools has no wheel: it builds with the locked
# setuptools), then Playwright's system deps (matches test-infra)
COPY backend/requirements-lock.txt /app/backend/
RUN pip install --no-cache-dir -i "$PIP_INDEX_URL" --only-binary :all: --no-binary proxy-tools --no-build-isolation -r /app/backend/requirements-lock.txt \
    && (playwright install-deps chromium 2>/dev/null || true)

# Backend code
COPY backend/ /app/backend/

# Frontend build from stage 1
COPY --from=frontend-builder /build/dist /app/frontend/dist

# Browser cache lives on the mounted volume; version is swapped by replacing
# the directory (no rebuild). AUTO_UPDATE=false keeps it from phoning home.
ENV CLOAKBROWSER_AUTO_UPDATE=false \
    CLOAKBROWSER_CACHE_DIR=/data/cloakbrowser \
    CLOAKBROWSER_MANAGER_DATA_DIR=/data

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8080/api/health')" || exit 1

VOLUME /data

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENTRYPOINT ["/entrypoint.sh"]
