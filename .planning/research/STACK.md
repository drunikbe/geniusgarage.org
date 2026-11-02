# Stack Research

**Domain:** Hardening of a one-page static site (nginx image on Docker Swarm, Cloudflare Tunnel ingress, GitHub Actions build-and-pin GitOps)
**Researched:** 2026-11-02
**Confidence:** HIGH (versions, digests and SHAs were read from the registries and the GitHub API on 2026-11-02; two behaviours are MEDIUM and are marked)

## Scope

This file covers only the tools that the seven target features need. The existing system (nginx template
with `envsubst`, the `deploy` branch pin, Arcane Git Sync, the tunnel) is mapped in `.planning/codebase/` and
is not repeated here. No new runtime dependency enters the image. No Node toolchain enters the repo or the image.

## eli14 summary

The site is a shop window. Today the window borrows its paint from a stranger's van every time someone looks
(the Tailwind CDN). The fix paints the window once, with the same paint brand and the same colour code, and
keeps the paint tin in the shop (a committed CSS file). The other changes are locks and labels: a list of who
may hang things in the window (CSP), exact part numbers on every spare part instead of "any model 1"
(digests and SHAs), a test drive before each delivery (CI checks), a spell checker for the work orders
(linters), and a shop assistant who no longer holds the master key (unprivileged nginx).
Today's risk is small; the future risk is a silent, unreviewed change that reaches production.

## Recommended Stack

### Core Technologies

| Technology | Version (pin) | Purpose | Why Recommended | Confidence |
|------------|---------------|---------|-----------------|------------|
| `nginx/nginx-unprivileged` (Docker Hub, new namespace) | `1.31.8-alpine-slim@sha256:633f37ad70b9fd48d4da573db1ebc9111a9ad174e5178e83bd2ef45381fde5e2` | Base image, replaces `nginx:1-alpine` | Official NGINX-maintained port of the upstream image. It runs as uid 101, has no `user` directive, keeps the pid in `/tmp`, and chowns `/etc/nginx` to uid 101, so the existing `RUN rm …/default.conf` and the `envsubst` template step keep working. `alpine-slim` has the same entrypoint and `gettext-envsubst`, but no extra modules (njs, perl, xslt). 1.31.x is mainline, which is what `nginx:1-alpine` tracks today. | HIGH |
| Tailwind CSS standalone CLI | `v3.4.17` (one-time, on a workstation) | Produces `styles.css` from the classes in `index.html` | `https://cdn.tailwindcss.com` redirects to `/3.4.17` today, so the same engine and version give the same CSS rules (preflight, `slate` palette, `dark:` as `prefers-color-scheme`). The standalone binary has no Node dependency. The output is committed as a static file; the image only `COPY`s it. | HIGH |
| `cloudflare/cloudflared` | `2026.10.7@sha256:4955524aeaa379e154023d5a027c250f7b35041a2e7e950cf13f144bc9b9c5ba` | Tunnel connector, replaces `:latest` | Version tag gives a readable pin and lets Dependabot propose updates; the digest makes a `git revert` restore the exact connector. Cloudflare supports only versions within one year of the newest release, so the pin must move at least yearly. | HIGH (version, digest); MEDIUM (support policy, from the Cloudflare downloads page via search) |
| nginx `add_header Content-Security-Policy … always;` | built in | CSP at server level | No module or tool needed. One line beside the existing headers, never inside a `location`. | HIGH |
| `server_tokens off;` | built in | Hides the nginx version in `Server` | One line in the `server` block. | HIGH |
| `.dockerignore` (allowlist form) | BuildKit, built in | Shrinks the build context | The workflow uses `context: .` (a path context), so BuildKit honours `.dockerignore`. An allowlist (`*` then `!index.html`, `!styles.css`, `!deploy/nginx.conf`) cannot leak a new file by default. | HIGH |

### GitHub Actions (pin to full commit SHA, version as a comment)

| Action | Current release | Commit SHA (resolved 2026-11-02) | Note |
|--------|-----------------|----------------------------------|------|
| `actions/checkout` | `v7.0.1` | `3d3c42e5aac5ba805825da76410c181273ba90b1` | v6+ persists credentials in a separate file; `git push` in the `pin` job still works. v7 blocks fork-PR checkout only for `pull_request_target`/`workflow_run`, which this repo does not use. |
| `docker/setup-buildx-action` | `v4.4.1` | `f87e5991a6d7451dcb8d9637bfbc97413f497069` | v4: Node 24 runtime, deprecated inputs removed (none used here). |
| `docker/login-action` | `v4.7.0` | `81c6f93d4bc991e510b342a00b419b3bb4efc5c6` | v4: Node 24 runtime. |
| `docker/build-push-action` | `v7.4.0` | `c3c9e263c25d99ce0380d002d59b67737d91b0dc` | v7: Node 24 runtime; removed `DOCKER_BUILD_NO_SUMMARY` and `DOCKER_BUILD_EXPORT_RETENTION_DAYS` (not used here). |

Form: `uses: docker/build-push-action@c3c9e263c25d99ce0380d002d59b67737d91b0dc # v7.4.0`.
The comment is what Dependabot rewrites together with the SHA. Moving to the new majors is part of the pin
work: the repo is on `v4`/`v3`/`v3`/`v6` today, so the first pinned set also upgrades. Confidence: HIGH.

### Supporting Tools (CI only, never in the image)

| Tool | Version (pin) | Purpose | When to Use | Confidence |
|------|---------------|---------|-------------|------------|
| `docker stack config -c deploy/production/compose.yaml` | Docker CLI on the runner | Compose lint against the Swarm stack schema | Every run. It needs no swarm (tested with swarm `inactive`), rejects unknown keys (`additional property 'ordr' is not allowed`, exit 1) and does not need the external secret. Better than `docker compose config`, which validates the Compose spec and only warns about Swarm keys. | HIGH (tested locally, Docker 29.9.2) |
| `rhysd/actionlint` | `1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667` | Workflow lint (syntax, expressions, `runs-on`, action inputs; `run:` blocks through the bundled shellcheck) | Every run: `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:1.7.12@sha256:… -color`. The image bundles shellcheck and pyflakes, so the inline `pin` script is also checked. | HIGH |
| `curl` + `docker run` in a `run:` step | runner built-ins | Image smoke test before push | Every run. No test framework: 15-25 lines of shell cover `nginx -t`, start, 200, headers, robots both states, uid. | HIGH |
| Dependabot version updates (`.github/dependabot.yml`) | GitHub-native | Keeps SHA and digest pins current | Three ecosystems: `github-actions` (`/`), `docker` (`/`), `docker-compose` (`/deploy/production`). No app install and no repo setting: the file enables it. | HIGH (ecosystems); MEDIUM (digest-bump behaviour, see below) |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Tailwind CLI `v3.4.17` binary for the workstation (`tailwindcss-macos-arm64`) | Regenerate `styles.css` when the classes in `index.html` change | Verify against the release `sha256sums.txt` before the first run. Record the exact command in `README.md` beside the local smoke test. |
| `hadolint/hadolint` `v2.15.1@sha256:32dac94127fd60b7b7e3fbfc65e1383b9b5e25c9bfd7b8536de7a539fe68a12d` | Dockerfile lint | Optional. Not in the target list (compose and workflow only). Add only if the Dockerfile grows. |
| `zizmorcore/zizmor` `v1.31.1` | Workflow security audit (unpinned uses, template injection, credential persistence) | Optional. actionlint plus SHA pins plus Dependabot cover the target. zizmor flags `persist-credentials` on the `pin` job, which needs the credentials, so it would need an inline ignore. |

## Installation

No package manager. All CI tools are pinned container images or runner built-ins.

```bash
# One time, on a workstation: generate the stylesheet with the same engine the Play CDN serves (3.4.17)
curl -sSLO https://github.com/tailwindlabs/tailwindcss/releases/download/v3.4.17/tailwindcss-macos-arm64
curl -sSLO https://github.com/tailwindlabs/tailwindcss/releases/download/v3.4.17/sha256sums.txt
grep macos-arm64 sha256sums.txt | shasum -a 256 -c -
chmod +x tailwindcss-macos-arm64
printf '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n' > /tmp/tw-in.css
./tailwindcss-macos-arm64 -i /tmp/tw-in.css -o styles.css --content index.html --minify

# CI lint (runner)
docker stack config -c deploy/production/compose.yaml > /dev/null
docker run --rm -v "$PWD:/repo" -w /repo \
  rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667 -color
```

```dockerfile
FROM nginx/nginx-unprivileged:1.31.8-alpine-slim@sha256:633f37ad70b9fd48d4da573db1ebc9111a9ad174e5178e83bd2ef45381fde5e2
# …existing lines unchanged; listen stays 80 (see "Port" below)
COPY index.html styles.css /usr/share/nginx/html/
```

```nginx
# server block, beside the other add_header lines (never inside a location)
server_tokens off;
add_header Content-Security-Policy "default-src 'none'; style-src 'self'; style-src-attr 'unsafe-inline'; script-src https://umami.lav.ren; connect-src https://umami.lav.ren; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'" always;
```

```yaml
# .github/workflows/deploy.yml — trigger additions
on:
  push:
    branches: [main]
    paths-ignore: ['**.md', '.planning/**', '.gitignore']
  pull_request:            # checks for every PR, Dependabot's included; no push, no pin
    paths-ignore: ['**.md', '.planning/**', '.gitignore']
  workflow_dispatch:
```

```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule: { interval: weekly }
    groups: { actions: { patterns: ['*'] } }
  - package-ecosystem: docker
    directory: /
    schedule: { interval: weekly }
  - package-ecosystem: docker-compose
    directory: /deploy/production
    schedule: { interval: weekly }
    ignore:
      - dependency-name: ghcr.io/drunikbe/geniusgarage.org   # CI pins this one
```

## Key Findings Per Target Feature

### 1. Local stylesheet instead of the Tailwind Play CDN

- Generate once with Tailwind CLI **v3.4.17** and commit `styles.css`. `<script src="https://cdn.tailwindcss.com">`
  becomes `<link rel="stylesheet" href="/styles.css">`. The image gets the file through the existing `COPY`.
- Parity: the Play CDN 302-redirects to `/3.4.17` (checked 2026-11-02). The same version keeps preflight
  (`h1` at body size and normal weight, `body` margin 0, system font stack) and the v3 `slate` hex palette.
- No build stage in the Dockerfile. The v3 standalone Linux binaries are glibc builds, so a builder stage
  would need a Debian base and a download on every uncached build, for a page that does not change.
- The minified output is a few kB (preflight plus about ten utilities); `gzip_types` already includes
  `text/css`. Exact size not measured.
- `styles.css` is a generated file. Its header comment, or the README, records the command and the version.

### 2. Content-Security-Policy

- Umami's tracker posts to `${script origin}/api/send` with `fetch` (read from the live
  `https://umami.lav.ren/script.js`). It therefore needs both `script-src` and `connect-src https://umami.lav.ren`.
- The `<a style="color: red; …">` attribute is an inline style. `style-src 'self'` alone blocks it and changes
  the link colour, which is a content change without consent. `style-src-attr 'unsafe-inline'` keeps it and
  still blocks `<style>` elements. Remove that token when the page-defect fix removes the inline style.
- The live page has no Cloudflare-injected scripts today (no Rocket Loader, no Web Analytics beacon). If one
  is turned on in the zone, the CSP must list it or the browser blocks it.
- The policy contains no `$`, so the image's `envsubst` step leaves it intact.

### 3. Pins

- Base image: tag **and** digest (`1.31.8-alpine-slim@sha256:…`). The full-version tag lets Dependabot parse
  a semver and propose `1.31.9`/`1.32.x`; the digest makes rebuilds reproducible.
- **Use `nginx/nginx-unprivileged`, not `nginxinc/nginx-unprivileged`.** The project moved its Docker Hub
  namespace: releases from 1.31.7 (mainline) and 1.30.6 (stable) publish only to `nginx/…`. The old
  `nginxinc/…` tags stopped updating on 2026-10-19 and resolve to an older digest
  (`sha256:a8cb0f…` versus `sha256:633f37…`).
- The project rebuilds every tag weekly (Monday night) and on critical CVEs. A digest pin therefore goes stale
  weekly by design; Dependabot proposes the new digest.
- cloudflared: version tag plus digest in `deploy/production/compose.yaml`. The pin job copies the whole file
  to `deploy`, so a Dependabot bump of cloudflared ships through the same pin and a revert restores it.
- Actions: full 40-character SHAs with a `# vX.Y.Z` comment (table above).

### 4. CI checks of the built image before the pin

Docker's documented "test before push" pattern: build with `load: true` under a local test tag, run the
tests, then run `docker/build-push-action` again with `push: true`; the second build is a cache hit.

| Check | Command shape | Why this form |
|-------|---------------|---------------|
| Config valid | `docker run --rm "$T" nginx -t` | The entrypoint renders `/etc/nginx/templates/*.template` only when the command starts with `nginx`, so this tests the real rendered file. |
| Rendered config is the right one | `docker run --rm "$T" nginx -T \| grep -q 'server_tokens off'` | If `envsubst` cannot write `conf.d`, it logs an error and `nginx -t` passes on an empty `conf.d`. The grep catches that. |
| Runs unprivileged | `docker run --rm --entrypoint id "$T" -u` → `101` | Proves the base-image swap. |
| Starts and serves | `docker run -d -p 8080:80 "$T"`, then `curl -fsS --retry 10 --retry-connrefused --retry-delay 1 -o /dev/null -w '%{http_code}' http://localhost:8080/` → `200` | Covers start-up and port 80 binding as uid 101. |
| Robots, fail-closed default | same container: `X-Robots-Tag: noindex, nofollow` present; `/robots.txt` → 200 with `Disallow: /` | The image default. |
| Robots, production value | second container with `-e ROBOTS_TAG=`: no `X-Robots-Tag`; `/robots.txt` → 404 | Mirrors `deploy/production/compose.yaml`. |
| Headers | CSP present; `Server: nginx` with no version; `/styles.css` → 200 `text/css` | Covers features 1, 2 and 7 in one place. |

Pushes and the pin run only on `push` to `main`. On `pull_request` the job stops after the tests
(`if: github.event_name == 'push'` on login, push and `pin`).

### 5. Lint

- Compose: `docker stack config -c deploy/production/compose.yaml > /dev/null` (Swarm schema, exit 1 on an
  unknown key). Do not add `yamllint`: the stack parser already rejects bad YAML, and yamllint only checks style.
- Workflow: actionlint `1.7.12` from its pinned image. Do not use `bash <(curl …/main/scripts/download-actionlint.bash)`
  from the actionlint docs: it runs unpinned remote code from `main`.

### 6. paths-ignore

- `'**.md'` replaces `'*.md'` (a single `*` does not cross `/`). Add `'.planning/**'` and `'.gitignore'`.
- The workflow is skipped only when **every** changed path matches. A mixed push still builds.
- A workflow skipped by path filtering leaves its checks "Pending". If branch protection ever requires these
  checks, a planning-only PR cannot merge. Branch protection is not visible from the repo.
- `.dockerignore` and `styles.css` must not match any ignore pattern; both change the image.

### 7. server_tokens, .dockerignore, unprivileged nginx

- **Port: keep `listen 80`.** Docker Engine sets `net.ipv4.ip_unprivileged_port_start=0` by default in every
  container that gets its own network namespace (`daemon/oci_linux.go`, since Docker 20.10). Swarm tasks on
  an overlay network qualify. uid 101 can therefore bind port 80, and the tunnel's `http://web:80` ingress (in
  the Zero Trust dashboard, outside the repo) needs no change. The image's `EXPOSE 8080` is metadata only; the
  existing `EXPOSE 80` and `HEALTHCHECK … http://localhost/` stay as they are.
- `RUN rm /etc/nginx/conf.d/default.conf` still works as uid 101 because the base image chowns `/etc/nginx` to
  uid 101. Keep it: the shipped `default.conf` listens on 8080 and would serve the stock page there.
- `server_tokens off` hides the version at the origin. Visitors already see `server: cloudflare` from the edge.

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Committed `styles.css` from Tailwind CLI 3.4.17 | Hand-written stylesheet (about 20 lines: the preflight parts that matter plus the used utilities) | If a readable, reviewable file matters more than exact parity. Verify with a side-by-side screenshot, light and dark. |
| Committed `styles.css` | Builder stage with `ADD --checksum=sha256:… <tailwind binary>` | If the page starts to change often and drift between `index.html` and `styles.css` becomes real. Needs a glibc builder base. |
| `nginx/nginx-unprivileged` | `nginx:1-alpine` plus `USER nginx` and own pid/temp-path edits | Never here: it re-implements what the unprivileged image already does. |
| `nginx/nginx-unprivileged` | Docker Hardened Images nginx (`dhi.io`) | If the org adopts DHI across stacks. Pulls need a Docker account. Out of scope for one page. |
| `listen 80` relying on Docker's default sysctl | `listen 8080` | Only together with a change of the tunnel ingress to `http://web:8080`, which is outside the repo. |
| Dependabot | Renovate | If grouping, schedules or `pinDigests` on tag-only references are needed. Requires installing the Renovate GitHub App or running a self-hosted action, which is a change outside the repo. |
| `docker stack config` | `docker compose config -q` | Never for this file: it validates the Compose spec, not the Swarm schema, and only warns on Swarm keys. |
| actionlint | zizmor in addition | If the workflows grow or take untrusted input. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| Tailwind v4 (CLI or `@tailwindcss/browser`) | Different preflight and an `oklch` palette: the page would look different, which is a content change without consent | Tailwind CLI v3.4.17 |
| Any CDN-hosted CSS, font or script for the new stylesheet | Owner's rule: every asset loads from a local copy | File baked into the image |
| `nginxinc/nginx-unprivileged` | Namespace frozen since 2026-10-19; no new nginx releases or CVE rebuilds | `nginx/nginx-unprivileged` |
| `:latest`, `1-alpine` or any tag without a digest | Changes without a repo change; a revert cannot restore it | `tag@sha256:…` |
| `@v4`-style action tags | A moved or compromised tag runs in jobs with `packages: write` and `contents: write` | Full SHA plus a version comment |
| `nginx -t` alone as the config check | Passes on an empty `conf.d` if the template step fails | `nginx -t` plus `nginx -T \| grep` plus a real start and `curl` |
| A test framework (bats, Goss, Testcontainers) | Seven checks fit in one shell step; a framework adds a dependency to maintain | `docker run` plus `curl` |
| `style-src 'unsafe-inline'` | Opens `<style>` injection as well | `style-src-attr 'unsafe-inline'` until the inline style is removed |
| `add_header` for the CSP inside a `location` | nginx drops every server-level header there, `X-Robots-Tag` included | Server-level `add_header … always` |
| `sysctls:` in the compose file for port 80 | Docker already sets the value; an extra key adds noise | Nothing |

## Stack Patterns by Variant

**If Andrei consents to the page-defect fixes (typo, inline colour, viewport, favicon):**
- Regenerate `styles.css` after the class change (`jusfify-center` → `justify-center` adds one utility).
- Drop `style-src-attr 'unsafe-inline'` from the CSP in the same change.

**If branch protection requires the new checks:**
- Replace `paths-ignore` on `pull_request` with an always-running job that exits early, or accept that
  planning-only PRs show a pending check.

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| `docker/*-action` v4/v7 (Node 24) | GitHub-hosted runners | Need Actions Runner ≥ 2.327.1; hosted runners meet it. |
| `nginx/nginx-unprivileged` uid 101 on port 80 | Docker Engine ≥ 20.10 with a private network namespace | Holds for Swarm overlay tasks and for `docker run -p` on the runner. Fails under `--network host` or rootless runtimes that do not set the sysctl. |
| Dependabot `docker-compose` ecosystem | Compose v2/v3 files | Supported for version updates; GitHub docs. |
| `docker stack config` | Docker CLI with the `stack` command | Works without an active swarm (tested). |

## Open Points (MEDIUM or unverified)

- **Dependabot digest bumps on an unchanged tag** (weekly nginx rebuilds): Dependabot updates the digest of a
  `tag@digest` reference, per secondary sources (Chainguard guide, Microsoft Retina PR). It does not supersede
  an open digest PR when a newer digest appears. Confidence MEDIUM. Check the first weekly run.
- **cloudflared release cadence**: seven releases in October 2026. Weekly Dependabot PRs for it are expected;
  a monthly schedule for the `docker-compose` entry is a valid trade-off. Every merge to `main` deploys.
- **`styles.css` size and visual parity**: not measured in this research (running the downloaded binary was
  not permitted in this session). Verify with a local `docker run` and a light/dark screenshot comparison
  against the live page before merge.
- **ubuntu-latest image version**: not checked; the steps use only `docker` and `curl`, which every hosted
  image ships.

## Sources

- GitHub API, releases and tag-to-commit resolution (2026-11-02): `actions/checkout`, `docker/setup-buildx-action`,
  `docker/login-action`, `docker/build-push-action`, `rhysd/actionlint`, `hadolint/hadolint`,
  `cloudflare/cloudflared`, `tailwindlabs/tailwindcss`, `zizmorcore/zizmor` — HIGH
- Docker Hub registry API, manifest digests (2026-11-02): `nginx/nginx-unprivileged`, `nginxinc/nginx-unprivileged`,
  `nginx`, `cloudflare/cloudflared`, `rhysd/actionlint`, `hadolint/hadolint` — HIGH
- [nginx/docker-nginx-unprivileged](https://github.com/nginx/docker-nginx-unprivileged) — README (registry move,
  8080 note, weekly rebuilds), `mainline/alpine-slim/Dockerfile` (uid 101, chown, envsubst),
  `entrypoint/docker-entrypoint.sh` and `20-envsubst-on-templates.sh` — HIGH
- [moby/moby `daemon/oci_linux.go`](https://github.com/moby/moby/blob/master/daemon/oci_linux.go) — default
  `net.ipv4.ip_unprivileged_port_start=0` for private network namespaces — HIGH
- `https://cdn.tailwindcss.com` — 302 to `/3.4.17` (curl, 2026-11-02) — HIGH
- `https://umami.lav.ren/script.js` and [umami `src/tracker/index.ts`](https://github.com/umami-software/umami/blob/master/src/tracker/index.ts) — `fetch` POST to `/api/send` on the script origin — HIGH
- `https://geniusgarage.org/` — no Cloudflare-injected scripts (curl, 2026-11-02) — HIGH
- Local test, Docker 29.9.2, swarm inactive: `docker stack config` passes the file and rejects key typos — HIGH
- [Docker docs: Test before push](https://docs.docker.com/build/ci/github-actions/test-before-push/) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4332) — HIGH
- [Docker docs: docker stack config](https://docs.docker.com/reference/cli/docker/stack/config/) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4342) — HIGH
- [GitHub docs: Workflow syntax, paths-ignore](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=2249) — HIGH
- [GitHub docs: Dependabot supported ecosystems](https://docs.github.com/code-security/dependabot/ecosystems-supported-by-dependabot/supported-ecosystems-and-repositories) — `docker-compose` ecosystem — MEDIUM (search summary)
- [dependabot-core `docker/README.md`](https://github.com/dependabot/dependabot-core/blob/main/docker/README.md) — tag schemas, digest-pin handling — HIGH
- [Chainguard: Dependabot and digest pins](https://edu.chainguard.dev/chainguard/containers/staying-secure/updating-images/dependabot/), [microsoft/retina #2228](https://github.com/microsoft/retina/pull/2228) — digest bump behaviour — MEDIUM
- [Cloudflare Tunnel downloads](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) — one-year support window — MEDIUM
- [actionlint usage docs](https://github.com/rhysd/actionlint/blob/main/docs/usage.md), actionlint `Dockerfile` (bundles shellcheck, pyflakes) — HIGH

---
*Stack research for: geniusgarage.org hardening milestone*
*Researched: 2026-11-02*
