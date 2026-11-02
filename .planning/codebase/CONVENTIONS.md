---
last_mapped_commit: 90c66dc8799089babfd08530b68446c7a8eda9f2
last_mapped_at: 2026-11-02
---
# Coding Conventions

**Analysis Date:** 2026-11-02

This repo has no application code. It holds one static page (`index.html`), an image
build (`Dockerfile`), nginx config (`deploy/nginx.conf`), a Swarm stack file
(`deploy/production/compose.yaml`), and one CI workflow (`.github/workflows/deploy.yml`).
The conventions below come from these files and from the commit history. No linter or
formatter config exists.

## Naming Patterns

**Files:**
- Lowercase, dot or hyphen separated: `index.html`, `nginx.conf`, `deploy.yml`, `compose.yaml`.
- The Dockerfile has no extension: `Dockerfile`.
- The nginx template is named `*.template` inside the image: `/etc/nginx/templates/default.conf.template`
  (source: `deploy/nginx.conf`, copied by `Dockerfile`).
- Deployment files live under `deploy/<env>/`: `deploy/production/compose.yaml`. The CI job reads `deploy/$ENV_NAME/compose.yaml`.
- Root docs are uppercase or title-case Markdown: `README.md`.

**Identifiers in configs:**
- Environment variables: UPPER_SNAKE_CASE. Examples: `ROBOTS_TAG`, `COMMIT_SHA`, `TUNNEL_TOKEN_FILE`, `ENV_NAME`.
- Swarm stack and service names: lowercase. Stack `geniusgarage`, services `web` and `cloudflared` (`deploy/production/compose.yaml`).
- Swarm secret name: `geniusgarage_cloudflared`, prefixed with the project name.
- GitHub workflow name and job ids: job ids are short lowercase (`build`, `pin`). Job display names are sentence case (`Build and push image`, `Pin image on the deploy branch`).
- GitHub step names are sentence case and imperative: `Checkout code`, `Log in to GitHub Container Registry`, `Render the pinned compose file`.

**Shell functions in workflows:**
- lowercase single word: `publish()` in `.github/workflows/deploy.yml`.

**Shell variables in workflows:**
- Local names are lowercase (`src`, `attempt`). Exported or job-level names are UPPER_SNAKE_CASE (`ENV_NAME`, `IMAGE`, `SHA`).

**HTML:**
- Custom Umami event names are sentence-style strings in `data-umami-event`: `"clicked on geniusgarageracing"` (`index.html`).

## Code Style

**Formatting:**
- No formatter config found (no `.prettierrc`, `.editorconfig`, or similar).
- Indentation in observed files:
  - `index.html`: 2 spaces. The markup looks Prettier-formatted (attribute wrapping, `</a\n>` closing style).
  - `deploy/nginx.conf`: 2 spaces inside `server {}` and `location {}` blocks.
  - `deploy/production/compose.yaml`: 2 spaces per YAML level.
  - `.github/workflows/deploy.yml`: 2 spaces per YAML level; shell in `run: |` blocks is indented 2 spaces further.
  - `Dockerfile`: no indentation; a continuation line uses 2 spaces (`HEALTHCHECK ... \` then `  CMD ...`).
- Line length: prose comments wrap near 80 columns (`Dockerfile`, `deploy/production/compose.yaml`, `deploy/nginx.conf`). Keep that width when editing comments.

**Linting:**
- Not detected. No ESLint, hadolint, yamllint, actionlint, or nginx `-t` step in CI.

**Line ending and encoding:**
- Not configured. Files are UTF-8. `deploy.yml` and `nginx.conf` use the Unicode arrow `→` and em dash `—` in comments and in one commit-message string (`chore(deploy): $ENV_NAME → sha-…`).

## Comments

Comments are a main convention in this repo. They explain *why* a setting exists, not what it does.

**Pattern:** a block comment above the line it explains. Examples:
- `deploy/nginx.conf` lines 22-25: explains that `${ROBOTS_TAG}` is an nginx-image template value and why an empty value sends no header.
- `deploy/nginx.conf` lines 29-31: warns that nginx drops server-level `add_header` in a `location` that sets its own.
- `Dockerfile` lines 16-18: explains the `envsubst` template step performed by the nginx image entrypoint.
- `deploy/production/compose.yaml` lines 1-19: a long header that names the source of truth, the prerequisite secret, and the ingress path.

**Rules visible in the files:**
- State the failure mode that the setting prevents, for example "Fails closed" (`Dockerfile` line 22) or "a non-matching sed exits 0 having changed nothing" (`deploy.yml` lines 87-88).
- Name the file, branch, or secret an operator must touch. Example: "CI is the only writer of the `deploy` branch: never edit the image line by hand" (`deploy/production/compose.yaml` lines 5-6).
- Keep a comment next to the value it governs. Example: the `image:` line has no trailing comment, because CI rewrites everything after the colon (`deploy/production/compose.yaml` lines 31-33).

**TODO/FIXME:** none found.

**HTML comments:** none found in `index.html`.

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

Commit subjects in the recent history use two forms:
- Conventional Commit type prefix: `docs: the GHCR package is already public`.
- Scope prefix with a colon and a short description: `geniusgarage.org: nginx image, production stack, pin job`.

The CI pin commit uses Conventional Commits with a scope: `chore(deploy): $ENV_NAME → sha-<12-char sha>`, body `Pinned by CI from <ref>@<sha>. Do not edit by hand; revert to roll back.` (`.github/workflows/deploy.yml` lines 120-121).

Do not edit the `deploy` branch by hand. Only CI writes it. Roll back with `git revert` of a pin commit (`README.md`, "Rollback").

## Branching and Changes

- Work lands on `main` through pull requests (`README.md`, "How it deploys").
- A push to `main` triggers production deploy. There is no staging.
- Docs-only changes to root `*.md` files do not trigger the build (`paths-ignore: '*.md'` in `deploy.yml`).

## Error Handling

**Container and nginx:**
- Fail closed by default. The image sends `noindex, nofollow` until a stack opts out (`Dockerfile` lines 22-25).
- `robots.txt` returns 404 in production, and a fixed `Disallow: /` body when `ROBOTS_TAG` is set (`deploy/nginx.conf` lines 33-42).

**CI:**
- Abort on any failed check and print a `::error::` annotation first.
- Retry a rejected push up to three times, re-reading the `deploy` branch each attempt, with `sleep 5` between tries (`deploy.yml` lines 125-130).

**Shell:**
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

---

*Convention analysis: 2026-11-02*
