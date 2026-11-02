# Project Research Summary

**Project:** geniusgarage.org
**Domain:** Hardening of a one-page static site (nginx image on Docker Swarm, Cloudflare Tunnel ingress, GitHub Actions build-and-pin GitOps)
**Researched:** 2026-11-02
**Confidence:** HIGH

## Executive Summary

geniusgarage.org is one legacy HTML page in an nginx image. CI builds the image on a push to `main` and pins it on the `deploy` branch. Arcane Git Sync applies that pin to the production swarm. There is no staging, so every merge is a production deploy. The milestone does not add product features. It hardens the delivery path and the image: a local stylesheet instead of the Tailwind Play CDN, a CSP, pinned versions, CI checks before the pin, lint, a correct `paths-ignore`, and unprivileged nginx.

The recommended approach is "test the exact image, then push it". CI builds with `load: true`, runs a shell test script (`deploy/test-image.sh`, `docker run` plus `curl`, no framework) and only then pushes and pins. The same checks run on pull requests, without push or pin. All later changes land behind this safety net. Use `nginx/nginx-unprivileged:1.31.8-alpine-slim` pinned by index digest, keep `listen 80`, generate `styles.css` once with Tailwind CLI v3.4.17 (the version the Play CDN serves today), and add the CSP only after the CDN reference is gone.

The core risk is "healthy-but-wrong". The Swarm rollback gate checks only that `/` answers 200. An unstyled page, a blocked Umami beacon, a flipped robots switch or a root container all stay in production. Each phase must add a CI assertion for the property it protects. Two further risks need sequencing: a rolling update with mixed old and new tasks (ship an asset before any reference to it), and the tunnel target `http://web:80`, which lives outside the repo (never change the port).

**eli14:** The site is a shop window, and every change goes straight into the window with no rehearsal. The plan first builds a test bench where each new window is checked before it goes in. Then it changes the locks and labels one at a time, and paints the window with its own paint instead of borrowed paint. The store guard only checks that the window is not broken, so the bench must also check that the window looks right. Today's risk is small; the future risk is a silent wrong change that stays in the window.

## Key Findings

### Recommended Stack

No new runtime dependency enters the image, and no Node toolchain enters the repo. Every tool is either built into nginx, Docker and GitHub, or runs once on a workstation or in CI. Detail: `STACK.md`.

**Core technologies:**
- `nginx/nginx-unprivileged:1.31.8-alpine-slim@sha256:633f37ad70b9fd48d4da573db1ebc9111a9ad174e5178e83bd2ef45381fde5e2` — base image, uid 101 — keeps the `envsubst` template entrypoint; `/etc/nginx` is owned by uid 101.
- Tailwind CSS standalone CLI v3.4.17 — one-time generation of a committed `styles.css` — same engine and version as the Play CDN, so preflight, the `slate` palette and `dark:` stay the same. Not v4: different preflight and palette (a visible change).
- `cloudflare/cloudflared:2026.10.7@sha256:4955524aeaa379e154023d5a027c250f7b35041a2e7e950cf13f144bc9b9c5ba` — tunnel connector, replaces `:latest` — must move at least yearly (Cloudflare support window).
- GitHub Actions pinned to 40-character SHAs with a `# vX.Y.Z` comment, upgraded at the same time to checkout v7.0.1, setup-buildx v4.4.1, login v4.7.0, build-push v7.4.0 (the current majors run on deprecated Node 20). SHAs are in `STACK.md`.
- `docker stack config -c deploy/production/compose.yaml` — compose lint against the Swarm schema (tested locally; no swarm needed). Not `docker compose config`, which only warns on Swarm keys.
- `rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667` — workflow lint, bundles shellcheck for the inline pin script.
- nginx built-ins — `add_header Content-Security-Policy … always` at server level, `server_tokens off`; `.dockerignore` in allowlist form.
- Dependabot (`github-actions`, `docker`, `docker-compose`) — update path for the pins.

**Conflict resolved — image namespace:** `PITFALLS.md` names `nginxinc/nginx-unprivileged`. `STACK.md` shows from the Docker Hub registry API and the upstream README that the project moved to `nginx/nginx-unprivileged`. Releases from 1.31.7 publish only there; `nginxinc/…` stopped updating on 2026-10-19 and resolves to an older digest. Use `nginx/nginx-unprivileged`. Read every `nginxinc/` command in `PITFALLS.md` (for example the `imagetools inspect` line) with the new namespace.

### Expected Features

Detail: `FEATURES.md`.

**Must have (this milestone):**
- Pre-deploy image test in CI before push and pin: `nginx -t`, `nginx -T | grep` for the rendered config, uid 101, `/` 200 with the link, robots in both states, headers, `/styles.css` 200 `text/css`.
- Lint of the production compose file and the workflow.
- `paths-ignore`: `'**.md'`, `'.planning/**'`, `'.gitignore'`.
- Actions pinned to SHAs; `cloudflared` pinned to version and digest.
- Image hardening: unprivileged base pinned by digest, `server_tokens off`, `.dockerignore`.
- Local stylesheet; then the CSP.
- Page defects (typo `jusfify-center`, inline `color: red`, viewport meta, `/favicon.ico` 404) — only with Andrei's consent.

**Should have:**
- Dependabot for the three ecosystems — pins without an update path go stale (base image digests change weekly; cloudflared ages out in a year).
- An HSTS `preload` decision recorded (see Pitfalls).

**Defer (v2+):**
- `zizmor` workflow audit, read-only root filesystem, local copy of the Umami tracker, description and social metadata, a designed favicon.
- Out of scope: staging, port 8080, a page build pipeline, any live-system change.

### Architecture Approach

The target delivery flow is build → load → test → (on `push` to `main` only) push → pin. A `lint` job runs in parallel, and `pin` needs both `lint` and `build`. Pull requests run lint and the image test but never log in, push or pin, and never use `pull_request_target`. The request path does not change: tunnel → `web:80` → nginx server-level headers → static files. Detail: `ARCHITECTURE.md`.

**Major components:**
1. `deploy/test-image.sh` — the image contract test; it covers what the Swarm healthcheck cannot.
2. `.github/workflows/deploy.yml` — `lint` and `build` jobs; push and `pin` gated on `push` events.
3. `Dockerfile` + `.dockerignore` — unprivileged base by digest; allowlist build context (`index.html`, `styles.css`, `deploy/nginx.conf`).
4. `deploy/nginx.conf` — `listen 80` kept, `server_tokens off`, CSP beside the other server-level headers, never inside a `location`.
5. `deploy/production/compose.yaml` — `cloudflared` pin; the pin job publishes this file, so compose-only changes must still trigger the workflow.

**Key patterns:** test the exact image that is pushed; fail before the pin; keep port 80 and change only the user (Docker sets `ip_unprivileged_port_start=0` per container namespace since 20.10); every step must leave production working if it merges alone.

### Critical Pitfalls

1. **Healthy-but-wrong deploys** — the Swarm gate checks only `/` 200. Add a CI assertion per protected property (robots both states, CSS served, CSP present, uid 101).
2. **`nginx -t` passes on an empty config** — if the template step fails, `conf.d` is empty and `nginx -t` passes. Run with `nginx` as the first argument (so the entrypoint renders templates) and grep `nginx -T` for a known line.
3. **Mixed versions during the rolling update** — two replicas with `start-first`; the new HTML can ask an old task for `/styles.css` and get a 404 that Cloudflare caches for 3 minutes. Ship the asset in one merge and the reference in the next.
4. **CSP blocks styling or analytics** — Umami needs `script-src` and `connect-src https://umami.lav.ren`. The inline `style=` on the link needs `style-src-attr 'unsafe-inline'` until the consented defect fix removes it. Never `'unsafe-inline'` in `style-src`. A Cloudflare zone feature (Rocket Loader, Web Analytics auto-inject, Zaraz) would also be blocked.
5. **Port or user regressions in the unprivileged swap** — moving to 8080 breaks the tunnel target outside the repo; a leftover `USER root` silently ships a root container. Keep `listen 80`; CI asserts `id -u` is `101`.
6. **Wrong or stale pins** — pin the multi-arch index digest, never an arch-suffixed `cloudflared` tag, peel annotated tags to commit SHAs, and keep an update path.
7. **`paths-ignore` too wide** — ignoring `deploy/**` means a `cloudflared` pin merges but never deploys. Ignore only `**.md`, `.planning/**`, `.gitignore`.

## Implications for Roadmap

Each phase is one or more pull requests, and each merge deploys. The order follows `ARCHITECTURE.md` "Suggested Build Order".

### Phase 1: CI safety net
**Rationale:** There is no staging. Every later change must be tested before the push.
**Delivers:** `deploy/test-image.sh` run against today's image; build → load → test → push; `pull_request` trigger without push or pin; `paths-ignore` fix; README smoke test replaced by the script.
**Addresses:** pre-deploy checks, `paths-ignore`.
**Avoids:** pitfalls 1 (tests after merge), 2 (false-green `nginx -t`), 3 (robots switch), 10 (paths-ignore scope).

### Phase 2: CI hardening and pins
**Rationale:** Lint must exist before the SHA edits so it checks them. A wrong SHA fails at job setup, before the pin.
**Delivers:** `lint` job (actionlint, `docker stack config`, guard that production keeps `ROBOTS_TAG: ''`); actions pinned to SHAs with the major upgrades; `pin` needs `[lint, build]`; `cloudflared` pinned in a separate merge, at the version that runs today.
**Uses:** actionlint 1.7.12, `docker stack config`, current action releases.
**Avoids:** pitfall 11; the checkout v6+ credential change (the first run after the bump must show a pin commit on `deploy`).

### Phase 3: Image hardening
**Rationale:** Independent of Phase 2 once Phase 1 has landed. The base swap and the digest pin go in one change, so the digest is pinned once.
**Delivers:** `.dockerignore` allowlist, `server_tokens off`, `nginx/nginx-unprivileged` by index digest, tests for uid 101 and a version-free `Server` header; HSTS `preload` decision recorded.
**Avoids:** pitfalls 4 (port), 5 (root or empty config), 12 (accidental preload commitment).

### Phase 4: Local stylesheet
**Rationale:** Must land before the CSP, or the CSP blocks the Play CDN and the page renders unstyled.
**Delivers:** committed `styles.css` from Tailwind CLI v3.4.17, in two merges: (1) the file in the image with no reference; (2) `index.html` references it and drops the CDN script. Screenshot parity in light and dark.
**Addresses:** "no CDN" standard.
**Avoids:** pitfalls 7 (fidelity), 8 (file missing or wrong type), 9 (mixed-version rollout).

### Phase 5: Content-Security-Policy
**Rationale:** Needs zero external style sources first.
**Delivers:** server-level CSP: `default-src 'self'; script-src 'self' https://umami.lav.ren; connect-src 'self' https://umami.lav.ren; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`. Ship as `Content-Security-Policy-Report-Only` first, then enforce in a second merge after a clean browser console and a recorded Umami view.
**Avoids:** pitfall 6.

### Phase 6: Page defects (consent-gated)
**Rationale:** Content changes need Andrei's consent per defect. Removing the inline style lets the CSP drop `style-src-attr 'unsafe-inline'` in the same PR.
**Delivers:** `justify-center`, inline colour removed, viewport meta, favicon (asset before reference); `styles.css` regenerated.
**Avoids:** visible change without consent; favicon mixed-version 404.

### Phase 7: Dependabot
**Rationale:** Pins without an update path rot. It needs Phases 1–3: every Dependabot merge is a deploy and must pass the PR-time image test.
**Delivers:** `.github/dependabot.yml` for `github-actions`, `docker`, `docker-compose` (`/deploy/production`); no auto-merge.

### Phase Ordering Rationale

- Phase 1 first: it turns every later merge from "deploy and hope" into "test, then deploy".
- Phases 2 and 3 are independent after Phase 1 and can run in parallel.
- Phases 4 → 5 → 6 are a strict chain: stylesheet before CSP, CSP before the defect fix that tightens it.
- Asset-before-reference and Report-Only-before-enforce both cost one extra merge and remove a visitor-facing failure window.

### Research Flags

Phases that need research during planning:
- **Phase 4:** stylesheet fidelity. `STACK.md` recommends the committed CLI output; `PITFALLS.md` prefers a hand-written file with a CI class check, or CLI output only with a rebuild-and-diff step. Recommendation: CLI v3.4.17 output plus a CI check that each class in `index.html` appears in `styles.css`.
- **Phase 5:** confirm Umami's exact request targets and the zone's script injection state just before the merge.
- **Phase 7:** Dependabot digest-bump behaviour for `tag@sha256` references (MEDIUM).

Phases with standard patterns (skip research):
- **Phase 1:** Docker's documented test-before-push pattern; commands are in `STACK.md`.
- **Phase 2:** SHAs and versions are already resolved (2026-11-02); re-resolve only if a release moves.
- **Phase 3:** image internals and the port-80 behaviour are verified.
- **Phase 6:** trivial edits once consent exists.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Versions, digests and SHAs read from registries and the GitHub API on 2026-11-02; `docker stack config` tested locally. cloudflared support policy MEDIUM. |
| Features | HIGH | Derived from PROJECT.md, CONCERNS.md and the repo; scope is fixed by the owner. |
| Architecture | HIGH | Small system, fully mapped; port-80 behaviour MEDIUM (moby PR plus upstream README). |
| Pitfalls | HIGH | Most backed by live probes and upstream source; Cloudflare cache and branch-protection behaviour MEDIUM. |

**Overall confidence:** HIGH

### Conflicts between research files

- **Image namespace:** resolved to `nginx/nginx-unprivileged` (see Stack).
- **PR checks:** `FEATURES.md` lists "checks on pull requests" as after-validation. `ARCHITECTURE.md` and `PITFALLS.md` put them in Phase 1. Recommendation: Phase 1, because every merge deploys and Dependabot PRs need them.
- **CSP rollout:** `ARCHITECTURE.md` gives one enforcing header; `PITFALLS.md` requires Report-Only first. Recommendation: Report-Only first (no staging).
- **Dependabot:** `FEATURES.md` says "only if the owner asks"; `ARCHITECTURE.md` and `STACK.md` recommend it. Open question for Andrei; the roadmap keeps it as the last, optional phase.

### Gaps to Address (checks only Andrei can do)

These live systems are outside the repo. None blocks a merge if handled at the listed time.
- **Branch protection on `main`:** require the `lint` and `build` checks after Phase 1; do not mark a path-filtered workflow as required. Optional: restrict `deploy` pushes to the Actions bot.
- **Production Docker Engine:** read-only check before Phase 3 — engine ≥ 20.10 and no override of `net.ipv4.ip_unprivileged_port_start`.
- **Running cloudflared version:** read-only check of the Swarm tasks before Phase 2's cloudflared pin.
- **Cloudflare zone:** before Phase 5 — Rocket Loader, Web Analytics auto-injection and Zaraz are off (off today, verified from the live page).
- **HSTS preload:** keep or remove the `preload` token; the domain is not eligible today (HTTP answers 200 with no redirect).
- **Consent per page defect:** typo, inline colour, viewport, favicon.
- **Dependabot:** wanted or not.

## Sources

### Primary (HIGH confidence)
- Repo files and `.planning/codebase/` (2026-11-02).
- Docker Hub registry API digests for `nginx/nginx-unprivileged`, `nginxinc/nginx-unprivileged`, `cloudflare/cloudflared`, `rhysd/actionlint`.
- GitHub API: releases and tag SHAs of the four actions; annotations of the last "Build and pin" run.
- [nginx/docker-nginx-unprivileged](https://github.com/nginx/docker-nginx-unprivileged) — namespace move, uid 101, pid in `/tmp`.
- nginx docker entrypoint scripts (`docker-entrypoint.sh`, `20-envsubst-on-templates.sh`).
- Live probes of geniusgarage.org, `/robots.txt`, `https://umami.lav.ren/script.js`, hstspreload.org API.
- Local test of `docker stack config` (Docker 29.9.2, swarm inactive).

### Secondary (MEDIUM confidence)
- [moby/moby PR #41030](https://github.com/moby/moby/pull/41030) — `ip_unprivileged_port_start=0` default.
- [Docker docs: Test before push](https://docs.docker.com/build/ci/github-actions/test-before-push/).
- [Umami tracker configuration](https://docs.umami.is/docs/tracker-configuration).
- [Cloudflare default cache behavior](https://developers.cloudflare.com/cache/concepts/default-cache-behavior).
- GitHub docs on required checks skipped by path filters; Dependabot ecosystems.

### Tertiary (LOW confidence)
- cloudflared one-year support window (downloads page via search, README mirrors).
- Community posts on non-root low-port binding.

---
*Research completed: 2026-11-02*
*Ready for roadmap: yes*
