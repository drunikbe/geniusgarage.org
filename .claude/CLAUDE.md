<!-- GSD:project-start source:PROJECT.md -->

## Project

**geniusgarage.org**

A one-page static website for the domain geniusgarage.org, owned by DRUNIK, and its image-based
deployment workflow. The page is the `index.html` that the legacy Hetzner box served, kept as it
was: it tells visitors that they are probably looking for "Genius Garage Racing by Casey Putsch" and
links to https://geniusgarageracing.com/. Since 2026-10-25 it serves from the production Docker
Swarm as stack `geniusgarage`, behind its own Cloudflare Tunnel.

**Core Value:** A visitor at geniusgarage.org always gets the page and its link to Genius Garage Racing, and every
change reaches production through the pinned, reversible deploy path.

### Constraints

- **Deploy**: a push to `main` deploys to production; there is no staging — every change goes to
  `main` by pull request and must be safe to ship as it lands
- **Deploy branch**: CI is the only writer of `deploy`; never edit the image line by hand and never
  run `docker stack deploy` — Git Sync applies what `deploy` says, and rollback is a revert
- **Registry**: the GHCR package `geniusgarage.org` must stay public — the swarm pulls without
  credentials, so a private package makes every pull fail
- **Indexing**: the image must keep failing closed (`ROBOTS_TAG` default `noindex, nofollow`);
  only the production compose sets it empty
- **Platform**: images are `linux/amd64` only — production nodes are amd64
- **Secrets**: no secret in the repo; the tunnel token stays the external Swarm secret
  `geniusgarage_cloudflared`
- **Assets**: every library, font and asset loads from a local copy, never a CDN — Andrei's standard
  (2026-11-01); a CDN can serve altered code
- **Content**: the page text and link stay as the legacy box served them unless Andrei consents to a
  change
- **Headers**: no `add_header` inside a `location` block — nginx would drop every server-level header,
  `X-Robots-Tag` included
<!-- GSD:project-end -->

<!-- GSD:stack-start source:codebase/STACK.md -->

## Technology Stack

## Languages

- HTML5 - the entire site, one file: `index.html` (27 lines)
- Tailwind CSS utility classes - applied as `class` attributes in `index.html`, loaded at runtime (see Frameworks)
- nginx configuration syntax - `deploy/nginx.conf` (server block, headers, gzip, robots.txt rule)
- Dockerfile syntax - `Dockerfile`
- YAML - `deploy/production/compose.yaml` (Docker Swarm stack), `.github/workflows/deploy.yml` (GitHub Actions)
- Inline CSS - one `style` attribute on a link in `index.html`
- Inline JavaScript - none. The only script is the external Umami tag (`index.html`, line 6)

## Runtime

- Static content served by nginx: `nginx:1-alpine` (base image in `Dockerfile`, `FROM nginx:1-alpine`)
- Browser runtime for the page; no server-side application code exists in the repo
- No Node.js, Python, Go, or other application runtime is used. No `package.json` or equivalent exists.
- Not applicable. No dependency manifest or lockfile is present.
- Lockfile: missing (nothing to lock)

## Frameworks

- None. The page is plain HTML.
- Tailwind CSS (CDN build) - loaded from `https://cdn.tailwindcss.com` in `index.html` (line 7). No version is pinned. It is not built or bundled in this repo.
- nginx 1.x (Alpine) - static file server, configured by `deploy/nginx.conf`
- Not detected. No test files, test runner, or test config exists in the repo.
- Manual check documented in `README.md` ("Test the image locally"): build the image, run it on port 8089, and run `curl -sI`.
- Docker - `Dockerfile` builds the image. No build stage: `index.html` is copied into `/usr/share/nginx/html/`.
- Docker BuildKit / Buildx - `# syntax=docker/dockerfile:1` header in `Dockerfile`; `docker/setup-buildx-action@v3` in CI
- Docker Swarm - runs the production stack, defined in `deploy/production/compose.yaml`
- Arcane Git Sync (huginn) - applies the `deploy` branch to the swarm. Mentioned in `deploy/production/compose.yaml` and `README.md`. It is not in this repo.

## Key Dependencies

- `nginx:1-alpine` (Docker Hub base image) - serves the page. Floating major tag `1`, so minor/patch versions change on rebuild. Defined in `Dockerfile`.
- `cloudflare/cloudflared:latest` - Cloudflare Tunnel connector, the only ingress path. Floating `latest` tag. Defined in `deploy/production/compose.yaml`.
- `https://cdn.tailwindcss.com` - Tailwind CSS, loaded by the browser at each page view. Unpinned. Defined in `index.html`.
- `https://umami.lav.ren/script.js` - Umami analytics script, loaded by the browser. Defined in `index.html`.
- GitHub Actions - CI runner (`ubuntu-latest`) in `.github/workflows/deploy.yml`
- Actions used in CI (all major-version tags):
- GitHub Container Registry (`ghcr.io`) - stores images as `ghcr.io/drunikbe/geniusgarage.org`. Written by CI with `GITHUB_TOKEN`. The package is public (see `README.md`).
- Docker build cache - GitHub Actions cache backend (`type=gha`) in `.github/workflows/deploy.yml`

## Configuration

- Image build argument: `COMMIT_SHA` (default `unknown`), set by CI to `github.sha`. Written into the OCI `org.opencontainers.image.revision` label in `Dockerfile`.
- Runtime environment variable: `ROBOTS_TAG`
- Swarm secret: `geniusgarage_cloudflared` (external). It holds the Cloudflare Tunnel token and is read through `TUNNEL_TOKEN_FILE=/run/secrets/geniusgarage_cloudflared`. The secret value is not in this repo.
- `.env` files: none tracked in this repo
- `Dockerfile` - image definition
- `deploy/nginx.conf` - copied to `/etc/nginx/templates/default.conf.template`
- `deploy/production/compose.yaml` - production stack. Its `image:` line is rewritten by CI.
- `.github/workflows/deploy.yml` - build, push, and pin workflow
- `.dockerignore`: not present. The build context is the full repo root.
- gzip enabled for text types, `gzip_min_length 1024`
- Security headers: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, `X-Robots-Tag`
- No Content-Security-Policy header is set
- `/robots.txt` returns a `Disallow: /` body while `ROBOTS_TAG` is set; otherwise it returns 404

## Platform Requirements

- Docker (to build and run the image locally, per `README.md`)
- Git, and a pull request to `main` for changes (per `README.md`)
- No local runtime, package manager, or build tool is required
- Docker Swarm with nodes labelled `role == apps` (`deploy/production/compose.yaml`)
- Image platform: `linux/amd64` only (`.github/workflows/deploy.yml`)
- Cloudflare Tunnel `geniusgarage.org (production)` for ingress
- Resource limits per `web` task: 0.50 CPU, 128M memory. Per `cloudflared` task: 0.25 CPU, 128M memory.
- Replicas: 2 for `web`, 2 for `cloudflared`

<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

## Naming Patterns

- Lowercase, dot or hyphen separated: `index.html`, `nginx.conf`, `deploy.yml`, `compose.yaml`.
- The Dockerfile has no extension: `Dockerfile`.
- The nginx template is named `*.template` inside the image: `/etc/nginx/templates/default.conf.template`
- Deployment files live under `deploy/<env>/`: `deploy/production/compose.yaml`. The CI job reads `deploy/$ENV_NAME/compose.yaml`.
- Root docs are uppercase or title-case Markdown: `README.md`.
- Environment variables: UPPER_SNAKE_CASE. Examples: `ROBOTS_TAG`, `COMMIT_SHA`, `TUNNEL_TOKEN_FILE`, `ENV_NAME`.
- Swarm stack and service names: lowercase. Stack `geniusgarage`, services `web` and `cloudflared` (`deploy/production/compose.yaml`).
- Swarm secret name: `geniusgarage_cloudflared`, prefixed with the project name.
- GitHub workflow name and job ids: job ids are short lowercase (`build`, `pin`). Job display names are sentence case (`Build and push image`, `Pin image on the deploy branch`).
- GitHub step names are sentence case and imperative: `Checkout code`, `Log in to GitHub Container Registry`, `Render the pinned compose file`.
- lowercase single word: `publish()` in `.github/workflows/deploy.yml`.
- Local names are lowercase (`src`, `attempt`). Exported or job-level names are UPPER_SNAKE_CASE (`ENV_NAME`, `IMAGE`, `SHA`).
- Custom Umami event names are sentence-style strings in `data-umami-event`: `"clicked on geniusgarageracing"` (`index.html`).

## Code Style

- No formatter config found (no `.prettierrc`, `.editorconfig`, or similar).
- Indentation in observed files:
- Line length: prose comments wrap near 80 columns (`Dockerfile`, `deploy/production/compose.yaml`, `deploy/nginx.conf`). Keep that width when editing comments.
- Not detected. No ESLint, hadolint, yamllint, actionlint, or nginx `-t` step in CI.
- Not configured. Files are UTF-8. `deploy.yml` and `nginx.conf` use the Unicode arrow `→` and em dash `—` in comments and in one commit-message string (`chore(deploy): $ENV_NAME → sha-…`).

## Comments

- `deploy/nginx.conf` lines 22-25: explains that `${ROBOTS_TAG}` is an nginx-image template value and why an empty value sends no header.
- `deploy/nginx.conf` lines 29-31: warns that nginx drops server-level `add_header` in a `location` that sets its own.
- `Dockerfile` lines 16-18: explains the `envsubst` template step performed by the nginx image entrypoint.
- `deploy/production/compose.yaml` lines 1-19: a long header that names the source of truth, the prerequisite secret, and the ingress path.
- State the failure mode that the setting prevents, for example "Fails closed" (`Dockerfile` line 22) or "a non-matching sed exits 0 having changed nothing" (`deploy.yml` lines 87-88).
- Name the file, branch, or secret an operator must touch. Example: "CI is the only writer of the `deploy` branch: never edit the image line by hand" (`deploy/production/compose.yaml` lines 5-6).
- Keep a comment next to the value it governs. Example: the `image:` line has no trailing comment, because CI rewrites everything after the colon (`deploy/production/compose.yaml` lines 31-33).

## Dockerfile Conventions

- Pin base images to a major line with a moving minor/patch: `FROM nginx:1-alpine`.
- Put `ARG` and `LABEL` for build metadata near the top. Use the OCI label keys: `org.opencontainers.image.source`, `org.opencontainers.image.revision`.
- Pass build metadata in from CI with `--build-arg`. CI passes `COMMIT_SHA=${{ github.sha }}` (`.github/workflows/deploy.yml`).
- Use `ENV` for the fail-closed default. `ENV ROBOTS_TAG="noindex, nofollow"` in `Dockerfile` is overridden per stack, not per build.
- Keep one `COPY` per artifact and point it at its final path: `COPY deploy/nginx.conf /etc/nginx/templates/default.conf.template`, `COPY index.html /usr/share/nginx/html/`.
- Use the exec form for `CMD`: `CMD ["nginx", "-g", "daemon off;"]`.
- Declare a `HEALTHCHECK` in the image, not in the stack file. `deploy/production/compose.yaml` line 41 relies on this.
- Use a `# syntax=docker/dockerfile:1` directive at the top.

## nginx Conventions

- Put `add_header` only at `server` level, with `always`. Do not add `add_header` inside `location` blocks. Comment at `deploy/nginx.conf` lines 29-31 states why.
- Use `try_files $uri $uri/ =404;` for static serving.
- Keep the template placeholders bare: `${ROBOTS_TAG}`. The nginx image's `envsubst` runs on defined variables only, so nginx variables such as `$uri` survive (`Dockerfile` lines 16-18).
- Use `gzip_types` with an explicit MIME list and a `gzip_min_length`.

## Docker Compose / Swarm Stack Conventions

- Top-level order in `deploy/production/compose.yaml`: `networks`, `secrets`, `services`.
- Declare external secrets with `external: true`. The secret value never appears in the file (`geniusgarage_cloudflared`).
- Pass a secret as a file path, not as an env value: `TUNNEL_TOKEN_FILE: /run/secrets/geniusgarage_cloudflared`.
- Use `deploy:` for Swarm-only settings: `replicas`, `placement.constraints`, `placement.preferences`, `update_config`, `rollback_config`, `restart_policy`, `resources.limits`.
- Use `order: start-first` and `failure_action: rollback` for rolling updates.
- Use inline list syntax for short lists: `networks: [internal]`, `constraints: ["node.labels.role == apps"]`.
- Quote numeric-looking strings: `cpus: '0.50'`, `ROBOTS_TAG: ''`.

## GitHub Actions Conventions

- Use pinned major versions of official actions: `actions/checkout@v4`, `docker/setup-buildx-action@v3`, `docker/login-action@v3`, `docker/build-push-action@v6`.
- Set `permissions:` explicitly at workflow and job level, least privilege. Workflow default is `contents: read`. `build` adds `packages: write`. `pin` uses `contents: write`.
- Set `timeout-minutes` on each job (15 for build, 5 for pin).
- Set `concurrency` with `cancel-in-progress: false` for deploy-related runs.
- Use `runs-on: ubuntu-latest`.
- Use `if:` on a job to restrict it to a branch (`if: github.ref_name == 'main'`).
- Use `${{ github.sha }}` and `${{ github.repository }}` for image tags.
- Fail loudly. Check each `sed` edit with a following `grep -q`, and exit 1 with `::error::` when it does not match (`deploy.yml` lines 84-97).
- Use `::warning::` for retry messages and `::error::` before `exit 1`.
- Use `set`-free shell. Steps rely on the default `bash -e` behavior and explicit `|| exit 1` or `|| return 1`.

## Git Commit Conventions

- Conventional Commit type prefix: `docs: the GHCR package is already public`.
- Scope prefix with a colon and a short description: `geniusgarage.org: nginx image, production stack, pin job`.

## Branching and Changes

- Work lands on `main` through pull requests (`README.md`, "How it deploys").
- A push to `main` triggers production deploy. There is no staging.
- Docs-only changes to root `*.md` files do not trigger the build (`paths-ignore: '*.md'` in `deploy.yml`).

## Error Handling

- Fail closed by default. The image sends `noindex, nofollow` until a stack opts out (`Dockerfile` lines 22-25).
- `robots.txt` returns 404 in production, and a fixed `Disallow: /` body when `ROBOTS_TAG` is set (`deploy/nginx.conf` lines 33-42).
- Abort on any failed check and print a `::error::` annotation first.
- Retry a rejected push up to three times, re-reading the `deploy` branch each attempt, with `sleep 5` between tries (`deploy.yml` lines 125-130).
- Use `|| return 1` or `|| exit 1` after each command that can fail inside a function.

## Logging

- Not applicable in code. No application runtime exists.
- CI output uses GitHub annotation prefixes: `::error::`, `::warning::`.
- nginx writes its default access and error logs (no custom `log_format` or `access_log` in `deploy/nginx.conf`).

## Analytics Markup

- `index.html` loads Umami with a `defer` script tag and tags a link with `data-umami-event="clicked on geniusgarageracing"`. Add new tracked elements with the same `data-umami-event` attribute.

## HTML and Front-End Conventions

- Use `<!DOCTYPE html>` and `<html lang="en">`.
- Use Tailwind utility classes in `class=` attributes. Tailwind comes from the CDN script tag `https://cdn.tailwindcss.com` (`index.html` line 7).
- Use `dark:` variants for dark mode (`dark:bg-slate-700 dark:text-white`).
- Inline `style=` is used for one link (`index.html` line 17). Other styling uses classes.
- Known issue in `index.html` line 10: the class `jusfify-center` is misspelled. It has no effect. The intended class is `justify-center`.

<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

## System Overview

```text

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

- No application code and no build stage. `Dockerfile` copies `index.html` as it is.
- Configuration is an nginx template. The nginx image's entrypoint runs `envsubst` on `/etc/nginx/templates/*.template` at container start.
- Ingress is outbound only. `cloudflared` dials the tunnel; the compose file publishes no port.
- Deploy state lives in git. The `deploy` branch holds the pinned compose that Arcane Git Sync applies (per `README.md` and `deploy/production/compose.yaml`).
- Fail-closed defaults. `Dockerfile` sets `ROBOTS_TAG="noindex, nofollow"`. Only the production compose sets `ROBOTS_TAG: ''`.

## Layers

- Purpose: Show the page and link to the racing site.
- Location: `index.html`
- Contains: HTML, inline `style` attribute, Tailwind utility classes, one Umami script tag, one `data-umami-event` attribute on the link.
- Depends on: External CDN `https://cdn.tailwindcss.com` and `https://umami.lav.ren/script.js`.
- Used by: nginx, served from `/usr/share/nginx/html/`.
- Purpose: Serve the page, set security headers, gzip, and answer `/robots.txt`.
- Location: `deploy/nginx.conf` (installed as `/etc/nginx/templates/default.conf.template`)
- Contains: One `server` block on port 80, one `location = /robots.txt`, one `location /`.
- Depends on: `ROBOTS_TAG` environment variable, substituted by `envsubst`.
- Used by: The `web` service.
- Purpose: Package nginx, config and page as one image.
- Location: `Dockerfile`
- Contains: `FROM nginx:1-alpine`, `ARG COMMIT_SHA`, OCI labels, `HEALTHCHECK` (`wget -qO- http://localhost/`), `STOPSIGNAL SIGQUIT`, `CMD ["nginx", "-g", "daemon off;"]`.
- Depends on: `deploy/nginx.conf`, `index.html`.
- Used by: CI (`.github/workflows/deploy.yml`) and local `docker build`.
- Purpose: Run and route the containers on the production swarm.
- Location: `deploy/production/compose.yaml`
- Contains: Overlay network `internal`, external secret `geniusgarage_cloudflared`, services `web` (2 replicas) and `cloudflared` (2 replicas).
- Depends on: Image `ghcr.io/drunikbe/geniusgarage.org:sha-<commit>`; a manually created Swarm secret; nodes labelled `role == apps`.
- Used by: Arcane Git Sync (per `README.md`), which reads the `deploy` branch.
- Purpose: Build, push and pin on every push to `main`.
- Location: `.github/workflows/deploy.yml`
- Contains: Job `build` (buildx, GHCR login, `linux/amd64`, GHA cache) and job `pin` (runs only when `github.ref_name == 'main'`).
- Depends on: `Dockerfile`, `deploy/production/compose.yaml`, `GITHUB_TOKEN`.
- Used by: GitHub Actions on push to `main` or manual `workflow_dispatch`.

## Data Flow

### Primary Request Path (visitor)

### Robots Path

### Deploy Path

- The page holds no state.
- Deployed version is the `image:` tag in the `deploy` branch copy of the compose file.
- Git history on `deploy` is the rollback record (`README.md`, "Rollback").

## Key Abstractions

- Purpose: A commit on `deploy` that sets the image tag to one commit SHA.
- Examples: Commit message format `chore(deploy): production → sha-<12 chars>` from `.github/workflows/deploy.yml`.
- Pattern: Rollback is `git revert` of a pin commit. Hand edits are forbidden (`deploy/production/compose.yaml` header comment).
- Purpose: One variable controls both the `X-Robots-Tag` header and the `robots.txt` response.
- Examples: `ROBOTS_TAG` in `Dockerfile`, `deploy/nginx.conf`, `deploy/production/compose.yaml`.
- Pattern: Empty string means indexable. Non-empty means `noindex` and `Disallow: /`.
- Purpose: Inject environment values into nginx config at container start.
- Examples: `deploy/nginx.conf` is copied to `/etc/nginx/templates/default.conf.template` in `Dockerfile`.
- Pattern: The default `conf.d/default.conf` is removed in `Dockerfile` so the template output is the only server config.

## Entry Points

- Location: `Dockerfile` (`CMD ["nginx", "-g", "daemon off;"]`)
- Triggers: `docker run`, or a Swarm task start.
- Responsibilities: nginx entrypoint renders the template, then nginx serves on port 80.
- Location: `.github/workflows/deploy.yml`
- Triggers: `push` to `main` (except `*.md` at root), `workflow_dispatch`.
- Responsibilities: Build and push the image; pin the production compose on `deploy` (only for `main`).
- Location: `deploy/production/compose.yaml`
- Triggers: Arcane Git Sync reads the `deploy` branch (per `README.md`).
- Responsibilities: Run `web` and `cloudflared` on the swarm.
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

### Running `docker stack deploy` by hand

### Adding `add_header` inside a `location` block

## Error Handling

- `Dockerfile` defaults `ROBOTS_TAG` to `noindex, nofollow`. Production must opt in by setting it empty.
- `deploy.yml` stops the `pin` job when the `image:` line does not match, or when the rendered file does not contain the new SHA. It states that a non-matching `sed` would otherwise pass silently.
- `deploy.yml` retries the `deploy` push up to 3 times, then fails.
- Swarm service `web` uses `update_config.failure_action: rollback` and `order: start-first` (`deploy/production/compose.yaml`). The image `HEALTHCHECK` gates the rollout.
- `restart_policy.condition: any` on both services (`deploy/production/compose.yaml`).

## Cross-Cutting Concerns

<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-fast` for a trivial task inline, with no subagents and no PLAN.md
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
