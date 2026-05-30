# ── Stage: runtime ──────────────────────────────────────────────────────────
FROM node:20-slim

# Install Chromium (used by Puppeteer instead of the bundled one)
RUN apt-get update && apt-get install -y \
      chromium \
      fonts-liberation \
      --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# Tell Puppeteer to use the system Chromium instead of downloading its own
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

WORKDIR /app

# Install dependencies first (layer cache)
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

# Copy source
COPY . .

# Run as non-root user — required before --no-sandbox becomes acceptable
RUN groupadd --gid 1001 appuser \
    && useradd --uid 1001 --gid 1001 --no-create-home appuser \
    && chown -R appuser:appuser /app
USER appuser

# Dashboard port
EXPOSE 3000

CMD ["node", "server.js"]
