---
last_mapped_commit: 90c66dc8799089babfd08530b68446c7a8eda9f2
last_mapped_at: 2026-11-02
---
<!-- refreshed: 2026-11-02 -->
# Architecture

**Analysis Date:** 2026-11-02

## System Overview

```text
┌─────────────────────────────────────────────────────────────┐
│                     Visitor browser                          │
│  loads index.html; Tailwind from cdn.tailwindcss.com;        │
│  Umami script from umami.lav.ren                             │
└───────────────────────────┬─────────────────────────────────┘
                            │ HTTPS
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  Cloudflare edge: hostnames geniusgarage.org, www (Zero Trust │
│  dashboard). Redirect Rule sends www to the apex.            │
└───────────────────────────┬─────────────────────────────────┘
                            │ outbound tunnel from cloudflared
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  Docker Swarm stack "geniusgarage" (overlay network          │
│  `internal`)                                                 │
│  `cloudflared` x2 ──▶ `web` x2 (nginx:1-alpine, port 80)     │
│  `deploy/production/compose.yaml`                            │
└─────────────────────────────────────────────────────────────┘
                            ▲
                            │ image pulled from GHCR, pinned by tag
┌─────────────────────────────────────────────────────────────┐
│  CI: `.github/workflows/deploy.yml`                          │
│  build + push image  ──▶  pin job rewrites compose on the    │
│  `deploy` branch                                             │
└─────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| Static page | Single HTML page with a heading and a link to Genius Garage Racing | `index.html` |
| Image build | Copies nginx config and page into `nginx:1-alpine` | `Dockerfile` |
| Web server config | Serves `/usr/share/nginx/html`, sets headers, gzip, robots.txt switch | `deploy/nginx.conf` |
| Production stack | Declares `web` and `cloudflared` services, replicas, placement, limits | `deploy/production/compose.yaml` |
| CI build and pin | Builds and pushes `sha-<commit>` image; commits pinned compose to `deploy` | `.github/workflows/deploy.yml` |
| Documentation | Describes deploy, ingress, indexing, rollback, local test | `README.md` |

## Pattern Overview

**Overall:** Static site in a single nginx container, behind a Cloudflare Tunnel, deployed to Docker Swarm through a GitOps-style pin.

**Key Characteristics:**
- No application code and no build stage. `Dockerfile` copies `index.html` as it is.
- Configuration is an nginx template. The nginx image's entrypoint runs `envsubst` on `/etc/nginx/templates/*.template` at container start.
- Ingress is outbound only. `cloudflared` dials the tunnel; the compose file publishes no port.
- Deploy state lives in git. The `deploy` branch holds the pinned compose that Arcane Git Sync applies (per `README.md` and `deploy/production/compose.yaml`).
- Fail-closed defaults. `Dockerfile` sets `ROBOTS_TAG="noindex, nofollow"`. Only the production compose sets `ROBOTS_TAG: ''`.

## Layers

**Content (static page):**
- Purpose: Show the page and link to the racing site.
- Location: `index.html`
- Contains: HTML, inline `style` attribute, Tailwind utility classes, one Umami script tag, one `data-umami-event` attribute on the link.
- Depends on: External CDN `https://cdn.tailwindcss.com` and `https://umami.lav.ren/script.js`.
- Used by: nginx, served from `/usr/share/nginx/html/`.

**Web server:**
- Purpose: Serve the page, set security headers, gzip, and answer `/robots.txt`.
- Location: `deploy/nginx.conf` (installed as `/etc/nginx/templates/default.conf.template`)
- Contains: One `server` block on port 80, one `location = /robots.txt`, one `location /`.
- Depends on: `ROBOTS_TAG` environment variable, substituted by `envsubst`.
- Used by: The `web` service.

**Image:**
- Purpose: Package nginx, config and page as one image.
- Location: `Dockerfile`
- Contains: `FROM nginx:1-alpine`, `ARG COMMIT_SHA`, OCI labels, `HEALTHCHECK` (`wget -qO- http://localhost/`), `STOPSIGNAL SIGQUIT`, `CMD ["nginx", "-g", "daemon off;"]`.
- Depends on: `deploy/nginx.conf`, `index.html`.
- Used by: CI (`.github/workflows/deploy.yml`) and local `docker build`.

**Runtime orchestration:**
- Purpose: Run and route the containers on the production swarm.
- Location: `deploy/production/compose.yaml`
- Contains: Overlay network `internal`, external secret `geniusgarage_cloudflared`, services `web` (2 replicas) and `cloudflared` (2 replicas).
- Depends on: Image `ghcr.io/drunikbe/geniusgarage.org:sha-<commit>`; a manually created Swarm secret; nodes labelled `role == apps`.
- Used by: Arcane Git Sync (per `README.md`), which reads the `deploy` branch.

**Delivery pipeline:**
- Purpose: Build, push and pin on every push to `main`.
- Location: `.github/workflows/deploy.yml`
- Contains: Job `build` (buildx, GHCR login, `linux/amd64`, GHA cache) and job `pin` (runs only when `github.ref_name == 'main'`).
- Depends on: `Dockerfile`, `deploy/production/compose.yaml`, `GITHUB_TOKEN`.
- Used by: GitHub Actions on push to `main` or manual `workflow_dispatch`.

## Data Flow

### Primary Request Path (visitor)

1. Browser resolves `geniusgarage.org` or `www.geniusgarage.org` at Cloudflare (`README.md`, "Ingress").
2. Cloudflare Tunnel forwards to `http://web:80` on the overlay network (`deploy/production/compose.yaml` comment on `web`).
3. nginx matches `location /` and runs `try_files $uri $uri/ =404;` against `/usr/share/nginx/html` (`deploy/nginx.conf`).
4. nginx returns `index.html`. Gzip applies when `gzip on` and the response is at least 1024 bytes (`gzip_min_length 1024`).
5. Browser loads Tailwind and Umami from external hosts (`index.html` lines 6–7).

### Robots Path

1. Request for `/robots.txt` matches `location = /robots.txt` (`deploy/nginx.conf`).
2. If `$robots_tag` is non-empty (image default), nginx returns `User-agent: *` / `Disallow: /`.
3. If `ROBOTS_TAG` is empty (production), nginx runs `try_files $uri =404`; no file exists, so the response is 404.

### Deploy Path

1. Push to `main` (not docs-only: `paths-ignore: '*.md'`) starts `deploy.yml` (`.github/workflows/deploy.yml`).
2. Job `build` builds `Dockerfile` for `linux/amd64`, tags `ghcr.io/<repo>:sha-<commit>`, pushes it.
3. Job `pin` checks that `deploy/production/compose.yaml` has an `image: ghcr.io/<repo>:` line, rewrites it with `sed` to `sha-<commit>`, and verifies the result.
4. Job `pin` commits the rendered file to the `deploy` branch (created as an orphan branch on first run) and pushes. It retries up to 3 times from a fresh fetch.
5. Arcane Git Sync applies the `deploy` branch copy (per `README.md`).

**State Management:**
- The page holds no state.
- Deployed version is the `image:` tag in the `deploy` branch copy of the compose file.
- Git history on `deploy` is the rollback record (`README.md`, "Rollback").

## Key Abstractions

**Pin:**
- Purpose: A commit on `deploy` that sets the image tag to one commit SHA.
- Examples: Commit message format `chore(deploy): production → sha-<12 chars>` from `.github/workflows/deploy.yml`.
- Pattern: Rollback is `git revert` of a pin commit. Hand edits are forbidden (`deploy/production/compose.yaml` header comment).

**Robots switch:**
- Purpose: One variable controls both the `X-Robots-Tag` header and the `robots.txt` response.
- Examples: `ROBOTS_TAG` in `Dockerfile`, `deploy/nginx.conf`, `deploy/production/compose.yaml`.
- Pattern: Empty string means indexable. Non-empty means `noindex` and `Disallow: /`.

**nginx template:**
- Purpose: Inject environment values into nginx config at container start.
- Examples: `deploy/nginx.conf` is copied to `/etc/nginx/templates/default.conf.template` in `Dockerfile`.
- Pattern: The default `conf.d/default.conf` is removed in `Dockerfile` so the template output is the only server config.

## Entry Points

**Container start:**
- Location: `Dockerfile` (`CMD ["nginx", "-g", "daemon off;"]`)
- Triggers: `docker run`, or a Swarm task start.
- Responsibilities: nginx entrypoint renders the template, then nginx serves on port 80.

**CI workflow:**
- Location: `.github/workflows/deploy.yml`
- Triggers: `push` to `main` (except `*.md` at root), `workflow_dispatch`.
- Responsibilities: Build and push the image; pin the production compose on `deploy` (only for `main`).

**Stack definition:**
- Location: `deploy/production/compose.yaml`
- Triggers: Arcane Git Sync reads the `deploy` branch (per `README.md`).
- Responsibilities: Run `web` and `cloudflared` on the swarm.

**Page:**
- Location: `index.html`
- Triggers: HTTP GET `/` (and `/index.html`) through nginx.

## Architectural Constraints

- **Threading:** Not applicable. No application code runs. nginx runs with `daemon off;` as PID 1 in the container.
- **Global state:** None in the repo. Runtime state is the `ROBOTS_TAG` env var and the `deploy` branch.
- **Circular imports:** Not applicable. No code modules.
- **Build stage:** None. `Dockerfile` has no build stage; the page is copied as-is.
- **Image platform:** `linux/amd64` only (`.github/workflows/deploy.yml`).
- **Concurrency:** One CI run per ref at a time; runs are queued, not cancelled (`concurrency` in `.github/workflows/deploy.yml`).
- **Secrets:** No secret is in the repo. The tunnel token is the external Swarm secret `geniusgarage_cloudflared` (`deploy/production/compose.yaml`).
- **External dependencies at runtime:** Tailwind CDN and Umami host (`index.html`, `deploy/nginx.conf` comment). No CSP is set (`deploy/nginx.conf`).
- **Stack placement:** `web` and `cloudflared` run only on nodes with `role == apps` (`deploy/production/compose.yaml`).

## Anti-Patterns

### Editing the pinned image line by hand

**What happens:** The `image:` line in `deploy/production/compose.yaml` on `main` is `sha-unpinned`, and the `deploy` copy is rewritten by CI.
**Why it's wrong:** `sha-unpinned` does not exist, so the `main` copy cannot be deployed. A hand edit on `deploy` is overwritten on the next push to `main`.
**Do this instead:** Change code or config on `main` by pull request. Let `.github/workflows/deploy.yml` set the tag. Roll back with `git revert` of a pin commit (`README.md`).

### Running `docker stack deploy` by hand

**What happens:** The stack is applied by Arcane Git Sync from `deploy`.
**Why it's wrong:** A manual deploy bypasses the git record that `README.md` and `deploy/production/compose.yaml` treat as the source of truth.
**Do this instead:** Revert the pin commit on `deploy` and push (`README.md`, "Rollback").

### Adding `add_header` inside a `location` block

**What happens:** Not present today. `deploy/nginx.conf` says it must not happen.
**Why it's wrong:** nginx drops every server-level `add_header` in a location that declares its own, which would remove the security headers, including `X-Robots-Tag`.
**Do this instead:** Put any new headers at server level, as `deploy/nginx.conf` does.

## Error Handling

**Strategy:** Fail closed for indexing. Fail loudly in CI.

**Patterns:**
- `Dockerfile` defaults `ROBOTS_TAG` to `noindex, nofollow`. Production must opt in by setting it empty.
- `deploy.yml` stops the `pin` job when the `image:` line does not match, or when the rendered file does not contain the new SHA. It states that a non-matching `sed` would otherwise pass silently.
- `deploy.yml` retries the `deploy` push up to 3 times, then fails.
- Swarm service `web` uses `update_config.failure_action: rollback` and `order: start-first` (`deploy/production/compose.yaml`). The image `HEALTHCHECK` gates the rollout.
- `restart_policy.condition: any` on both services (`deploy/production/compose.yaml`).

## Cross-Cutting Concerns

**Logging:** Not configured in the repo. nginx writes its default logs; no log config file is present.
**Validation:** Not applicable to application input. The compose and workflow contain `grep` checks on the pin.
**Authentication:** Visitor-facing: none. The Cloudflare Zero Trust dashboard controls the tunnel and hostnames (`README.md`). The GHCR package is public (`README.md`).
**Analytics:** Umami script in `index.html`, with one custom event on the outbound link (`data-umami-event`).
**Security headers:** Set in `deploy/nginx.conf`: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, `X-Robots-Tag`.

---

*Architecture analysis: 2026-11-02*
