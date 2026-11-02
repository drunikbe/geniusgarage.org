---
last_mapped_commit: 90c66dc8799089babfd08530b68446c7a8eda9f2
last_mapped_at: 2026-11-02
---
# External Integrations

**Analysis Date:** 2026-11-02

## APIs & External Services

**Analytics:**
- Umami (self-hosted at `umami.lav.ren`) - page analytics
  - Loaded by: `<script defer src="https://umami.lav.ren/script.js" data-website-id="a869ad7d-7807-476b-aad9-7a1b31f0d84e">` in `index.html` (line 6)
  - SDK/Client: none. The script runs in the browser and sends events to the Umami host.
  - Auth: none. The website ID is a public identifier in the HTML.
  - Custom events: the outbound link in `index.html` has `data-umami-event="clicked on geniusgarageracing"`

**Frontend CSS delivery:**
- Tailwind CSS CDN - `https://cdn.tailwindcss.com`, loaded synchronously in `<head>` of `index.html` (line 7)
  - SDK/Client: none. Classes are used directly in `class` attributes.
  - Auth: none
  - Version: not pinned

**Outbound links (not API calls):**
- `https://geniusgarageracing.com/` - the only link target in `index.html` (line 19), labelled "Genius Garage Racing by Casey Putsch"

## Data Storage

**Databases:**
- Not detected. The repo has no database client, schema, or migration files.

**File Storage:**
- Local filesystem only, inside the container: the site is baked into `/usr/share/nginx/html/` by `Dockerfile` (`COPY index.html`)

**Caching:**
- None at the application level
- nginx serves static files without a cache directive in `deploy/nginx.conf`
- Docker build cache uses the GitHub Actions cache backend (`cache-from: type=gha`, `cache-to: type=gha,mode=max` in `.github/workflows/deploy.yml`). This is a build cache, not a runtime cache.

## Authentication & Identity

**Auth Provider:**
- None for visitors. The site has no login, sessions, or user accounts.
- Cloudflare Zero Trust is the Cloudflare account dashboard that owns the tunnel and public hostnames. It is managed outside this repo ("remotely managed" tunnel, per `deploy/production/compose.yaml`).
- GitHub (`GITHUB_TOKEN`) authenticates CI to GHCR and to the `deploy` branch (`.github/workflows/deploy.yml`):
  - Registry login: `docker/login-action@v3` with `secrets.GITHUB_TOKEN`
  - Branch push: `permissions: contents: write` on the `pin` job, using the default token
- Cloudflare Tunnel token - Swarm secret `geniusgarage_cloudflared`, read at `/run/secrets/geniusgarage_cloudflared` by the `cloudflared` service. Not stored in this repo.

## Monitoring & Observability

**Error Tracking:**
- None detected in the repo

**Logs:**
- nginx default access and error logs in the container (`nginx -g "daemon off;"` in `Dockerfile`). No log shipping is configured in the repo.
- Umami analytics, as described above (page views and the one custom event)

**Health checks:**
- Docker `HEALTHCHECK` in `Dockerfile`: `wget -qO- http://localhost/` every 30s, 3s timeout, 3 retries
- The Swarm `start-first` update order depends on this check (`deploy/production/compose.yaml`)

## CI/CD & Deployment

**Hosting:**
- Docker Swarm production stack `geniusgarage` (`deploy/production/compose.yaml`)
- Ingress through Cloudflare Tunnel (`cloudflared`); no published ports
- Hostnames `geniusgarage.org` and `www.geniusgarage.org` route to `http://web:80` in the Cloudflare Zero Trust dashboard (per the comment in `deploy/production/compose.yaml` and `README.md`)
- A Cloudflare Redirect Rule sends `www` to the apex (`README.md`). This rule is not in the repo.

**Container Registry:**
- GitHub Container Registry: `ghcr.io/drunikbe/geniusgarage.org`
- Tags written by CI: `sha-<full commit SHA>`
- Package visibility: public, so swarm nodes pull without credentials (`README.md`)

**CI Pipeline:**
- GitHub Actions, workflow `Build and pin` in `.github/workflows/deploy.yml`
- Trigger: push to `main` (ignores root `*.md`), or manual `workflow_dispatch`
- Jobs:
  1. `build` - builds `linux/amd64` image with `Dockerfile`, pushes to GHCR
  2. `pin` - runs only when `github.ref_name == 'main'`. Rewrites the `image:` line in `deploy/production/compose.yaml` to `sha-<commit>` and commits to the `deploy` branch as `github-actions[bot]`
- Deploy application: Arcane Git Sync (huginn) reads the `deploy` branch and applies the stack. This tool is outside the repo.

## Environment Configuration

**Required env vars:**
- `ROBOTS_TAG` - image default `noindex, nofollow`; production sets `''` (`Dockerfile`, `deploy/production/compose.yaml`)
- `TUNNEL_TOKEN_FILE` - `/run/secrets/geniusgarage_cloudflared` for the `cloudflared` service (`deploy/production/compose.yaml`)
- `COMMIT_SHA` - build argument, set by CI (`Dockerfile`, `.github/workflows/deploy.yml`)

**Secrets location:**
- Cloudflare Tunnel token: Docker Swarm external secret `geniusgarage_cloudflared`, created once on a manager node (`deploy/production/compose.yaml`, `README.md`)
- GitHub token: `secrets.GITHUB_TOKEN`, provided by GitHub Actions per run
- No secret values are stored in the repo

## Webhooks & Callbacks

**Incoming:**
- None. The site has no endpoints beyond static files. The `/robots.txt` location is generated by nginx (`deploy/nginx.conf`).

**Outgoing:**
- Umami event and page-view requests from visitor browsers to `umami.lav.ren` (`index.html`)
- Tailwind CSS requests from visitor browsers to `cdn.tailwindcss.com` (`index.html`)
- Cloudflare Tunnel connector traffic from `cloudflared` to Cloudflare's edge (outbound only; `deploy/production/compose.yaml`)
- Image pulls from GHCR by swarm nodes (`deploy/production/compose.yaml`)

**Note on CDN loading:** `index.html` loads Tailwind from `cdn.tailwindcss.com`. The Tailwind script is not pinned and has no Subresource Integrity (SRI) attribute. `deploy/nginx.conf` sets no Content-Security-Policy, and its comment says the page loads Tailwind and Umami from those hosts. Andrei's rule asks that pages load every library from a local copy, not from a CDN. This repo does not follow that rule today.

---

*Integration audit: 2026-11-02*
