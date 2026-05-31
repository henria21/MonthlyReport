# Docker

Docker bundles Node.js + Chromium so you don't need to install anything locally except Docker itself.

---

## Setup

```bash
# Copy and fill in credentials first
cp .env.example .env
# edit .env with your bank credentials
```

---

## Dashboard

```bash
# Build the image and start the dashboard on http://localhost:3000
docker compose up -d dashboard

# View logs
docker compose logs -f dashboard

# Stop
docker compose down
```

The dashboard container runs `node app.js` and binds to `127.0.0.1:3000` (localhost only — not exposed on the network).

---

## Scraper

The scraper runs as a one-off container, writes to the shared `reports/` folder, and exits:

```bash
# Last 1 month
docker compose run --rm scraper

# Last 12 months
docker compose run --rm scraper node report.js 12

# Current month + future charges only
docker compose run --rm scraper node report.js 0
```

`reports/` is mounted from the host, so data persists across container restarts and is readable by both containers.

---

## How it works

| Detail | Value |
|---|---|
| Base image | `node:20-slim` |
| Chromium | System package (`apt install chromium`) — Puppeteer's own download is skipped |
| Browser mode | Headless (no display available in container) |
| User | Non-root `appuser` (uid 1001) |
| Port binding | `127.0.0.1:3000:3000` — localhost only |
| Credentials | Passed via `env_file: .env` — never baked into the image |
| `.git`, `reports/`, `.env` | Excluded from the image via `.dockerignore` |

---

## Rebuilding after code changes

```bash
docker compose build
docker compose up -d dashboard
```

---

## Notes

- All scrapers run headless inside the container.
- If you see 429 / WAF errors for Visa Cal or Max, try running those scrapers locally (outside Docker) where the browser fingerprint is less suspicious.
- Isracard is unaffected — it uses a direct API approach with no browser fingerprint issues.
