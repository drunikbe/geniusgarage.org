---
last_mapped_commit: 90c66dc8799089babfd08530b68446c7a8eda9f2
last_mapped_at: 2026-11-02
---
# Technology Stack

**Analysis Date:** 2026-11-02

## Languages

**Primary:**
- HTML5 - the entire site, one file: `index.html` (27 lines)
- Tailwind CSS utility classes - applied as `class` attributes in `index.html`, loaded at runtime (see Frameworks)

**Secondary:**
- nginx configuration syntax - `deploy/nginx.conf` (server block, headers, gzip, robots.txt rule)
- Dockerfile syntax - `Dockerfile`
- YAML - `deploy/production/compose.yaml` (Docker Swarm stack), `.github/workflows/deploy.yml` (GitHub Actions)
- Inline CSS - one `style` attribute on a link in `index.html`
- Inline JavaScript - none. The only script is the external Umami tag (`index.html`, line 6)

## Runtime

**Environment:**
- Static content served by nginx: `nginx:1-alpine` (base image in `Dockerfile`, `FROM nginx:1-alpine`)
- Browser runtime for the page; no server-side application code exists in the repo
- No Node.js, Python, Go, or other application runtime is used. No `package.json` or equivalent exists.

**Package Manager:**
- Not applicable. No dependency manifest or lockfile is present.
- Lockfile: missing (nothing to lock)

## Frameworks

**Core:**
- None. The page is plain HTML.
- Tailwind CSS (CDN build) - loaded from `https://cdn.tailwindcss.com` in `index.html` (line 7). No version is pinned. It is not built or bundled in this repo.
- nginx 1.x (Alpine) - static file server, configured by `deploy/nginx.conf`

**Testing:**
- Not detected. No test files, test runner, or test config exists in the repo.
- Manual check documented in `README.md` ("Test the image locally"): build the image, run it on port 8089, and run `curl -sI`.

**Build/Dev:**
- Docker - `Dockerfile` builds the image. No build stage: `index.html` is copied into `/usr/share/nginx/html/`.
- Docker BuildKit / Buildx - `# syntax=docker/dockerfile:1` header in `Dockerfile`; `docker/setup-buildx-action@v3` in CI
- Docker Swarm - runs the production stack, defined in `deploy/production/compose.yaml`
- Arcane Git Sync (huginn) - applies the `deploy` branch to the swarm. Mentioned in `deploy/production/compose.yaml` and `README.md`. It is not in this repo.

## Key Dependencies

**Critical:**
- `nginx:1-alpine` (Docker Hub base image) - serves the page. Floating major tag `1`, so minor/patch versions change on rebuild. Defined in `Dockerfile`.
- `cloudflare/cloudflared:latest` - Cloudflare Tunnel connector, the only ingress path. Floating `latest` tag. Defined in `deploy/production/compose.yaml`.
- `https://cdn.tailwindcss.com` - Tailwind CSS, loaded by the browser at each page view. Unpinned. Defined in `index.html`.
- `https://umami.lav.ren/script.js` - Umami analytics script, loaded by the browser. Defined in `index.html`.

**Infrastructure:**
- GitHub Actions - CI runner (`ubuntu-latest`) in `.github/workflows/deploy.yml`
- Actions used in CI (all major-version tags):
  - `actions/checkout@v4`
  - `docker/setup-buildx-action@v3`
  - `docker/login-action@v3`
  - `docker/build-push-action@v6`
- GitHub Container Registry (`ghcr.io`) - stores images as `ghcr.io/drunikbe/geniusgarage.org`. Written by CI with `GITHUB_TOKEN`. The package is public (see `README.md`).
- Docker build cache - GitHub Actions cache backend (`type=gha`) in `.github/workflows/deploy.yml`

## Configuration

**Environment:**
- Image build argument: `COMMIT_SHA` (default `unknown`), set by CI to `github.sha`. Written into the OCI `org.opencontainers.image.revision` label in `Dockerfile`.
- Runtime environment variable: `ROBOTS_TAG`
  - Default in `Dockerfile`: `"noindex, nofollow"`
  - Set to `''` in `deploy/production/compose.yaml`
  - Consumed by the nginx template `deploy/nginx.conf` through the nginx image's `envsubst` entrypoint, which writes `/etc/nginx/conf.d/default.conf` at container start
- Swarm secret: `geniusgarage_cloudflared` (external). It holds the Cloudflare Tunnel token and is read through `TUNNEL_TOKEN_FILE=/run/secrets/geniusgarage_cloudflared`. The secret value is not in this repo.
- `.env` files: none tracked in this repo

**Build:**
- `Dockerfile` - image definition
- `deploy/nginx.conf` - copied to `/etc/nginx/templates/default.conf.template`
- `deploy/production/compose.yaml` - production stack. Its `image:` line is rewritten by CI.
- `.github/workflows/deploy.yml` - build, push, and pin workflow
- `.dockerignore`: not present. The build context is the full repo root.

**Serving behavior (from `deploy/nginx.conf`):**
- gzip enabled for text types, `gzip_min_length 1024`
- Security headers: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, `X-Robots-Tag`
- No Content-Security-Policy header is set
- `/robots.txt` returns a `Disallow: /` body while `ROBOTS_TAG` is set; otherwise it returns 404

## Platform Requirements

**Development:**
- Docker (to build and run the image locally, per `README.md`)
- Git, and a pull request to `main` for changes (per `README.md`)
- No local runtime, package manager, or build tool is required

**Production:**
- Docker Swarm with nodes labelled `role == apps` (`deploy/production/compose.yaml`)
- Image platform: `linux/amd64` only (`.github/workflows/deploy.yml`)
- Cloudflare Tunnel `geniusgarage.org (production)` for ingress
- Resource limits per `web` task: 0.50 CPU, 128M memory. Per `cloudflared` task: 0.25 CPU, 128M memory.
- Replicas: 2 for `web`, 2 for `cloudflared`

---

*Stack analysis: 2026-11-02*
