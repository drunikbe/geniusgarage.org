# Architecture Research

**Domain:** Static site in an nginx image, built and pinned by GitHub Actions, applied to Docker Swarm by Arcane Git Sync (GitOps pin on a `deploy` branch)
**Researched:** 2026-11-02
**Confidence:** HIGH for the change map and the build order (derived from the five tracked files). MEDIUM for runtime facts verified on the web (non-root port 80, entrypoint behaviour, required-check behaviour).

> **eli14.** The site is a shop with one shelf. CI is the delivery van, the `deploy` branch is the delivery note,
> and Swarm is the shop assistant who puts on the shelf what the note says. Today the van drives straight from
> the factory to the shop. Nobody opens the box on the way. The first job is to add an inspection bay to the van:
> open the box, check it, then deliver. After that, every other change (new paint, new locks, a new label) passes
> the inspection before it reaches the shelf. If you change the paint first, a bad box can reach the shop today.

## Standard Architecture

### System Overview (target state)

```text
                 ┌──────────────────────────── pull request ─────────────────────────────┐
                 │  deploy.yml (the PR's own copy)                                       │
                 │   lint ─────────── actionlint · stack-file check · ROBOTS_TAG guard   │
                 │   build ── load ── test-image.sh (both robots states, headers,        │
                 │                    non-root, healthcheck command)   NO push, NO pin   │
                 └───────────────────────────────────────────────────────────────────────┘
                                      │ merge (only if checks are green — needs a live
                                      ▼  GitHub branch rule, see "Live-system flags")
┌──────────────────────────────── push to main ──────────────────────────────────────────┐
│ paths-ignore: '*.md', '.planning/**', '.gitignore'   → planning-only pushes stop here   │
│                                                                                         │
│  lint ─────────────────────────────┐                                                    │
│  build ── load ── test ── push ────┴──► pin (needs: lint, build) ──► `deploy` branch    │
│  (one image; the tested image is      (sed on the web image line;                       │
│   the pushed image)                    cloudflared line stays as written on main)       │
└─────────────────────────────────────────────────────────────────────────┬──────────────┘
                                                                          │ Arcane Git Sync
                                                                          ▼
┌──────────────────── Docker Swarm stack `geniusgarage` (overlay `internal`) ────────────┐
│  cloudflared ×2 (pinned version) ──► web ×2  http://web:80                             │
│                                       nginx, non-root, port 80 kept,                   │
│                                       start-first + HEALTHCHECK + failure_action:      │
│                                       rollback                                         │
└────────────────────────────────────────────────────────────────────────▲───────────────┘
                                                                         │ outbound tunnel
┌────────────────────────── Cloudflare edge (live, outside repo) ────────┴───────────────┐
│ hostnames → http://web:80 (unchanged) · www → apex redirect · must NOT inject scripts   │
└────────────────────────────────────────────────────────────────────────▲───────────────┘
                                                                         │ HTTPS
                       Visitor browser: index.html + /styles.css (same origin)
                       + umami.lav.ren/script.js → beacon to umami.lav.ren (CSP allows)
```

### Component Responsibilities and Change Map

| Component | Owns | Target changes | Talks to |
|-----------|------|----------------|----------|
| `index.html` | Page markup and the Umami tag | Drop `<script src="https://cdn.tailwindcss.com">`; add `<link rel="stylesheet" href="/styles.css">`. Later, with consent: viewport meta, `jusfify-center`, inline `style`, favicon link | Served by nginx; loads `/styles.css` and the Umami script |
| `styles.css` (new, repo root) | Every rule the page uses, same look as the Tailwind Play CDN output | New file, committed. No build stage in the image | Read by the browser from the same origin |
| `Dockerfile` | Image contents, user, healthcheck | Base `nginx/nginx-unprivileged:<ver>-alpine@sha256:…` (digest pin and base swap in one change); `COPY index.html styles.css /usr/share/nginx/html/`. `EXPOSE 80` and the healthcheck URL stay as they are because the port stays 80 | Reads `deploy/nginx.conf`, `index.html`, `styles.css` |
| `.dockerignore` (new) | Build context | Allowlist: `*`, then `!index.html`, `!styles.css`, `!deploy/nginx.conf` | Read by buildx |
| `deploy/nginx.conf` | Server block, headers, robots switch | `server_tokens off;` and `add_header Content-Security-Policy "…" always;` at **server level**, next to the existing headers. No `add_header` in any `location` | Rendered by the image entrypoint (envsubst) at start |
| `deploy/production/compose.yaml` | Stack spec | `cloudflare/cloudflared:<version>` (optionally `@sha256:`). `web` image line untouched (`sha-unpinned`, the pin target). No port change | Read by the pin job on `main`; the `deploy` copy is read by Arcane |
| `deploy/test-image.sh` (new) | Image contract test | Runs the image in both robots states and checks it. Used by CI and by hand (replaces the README smoke test) | Called by the `build` job between load and push |
| `.github/workflows/deploy.yml` | Gates and the pin | `pull_request` trigger; wider `paths-ignore`; `lint` job; `build` job becomes build(load) → test → push; `pin` needs `[lint, build]`; every `uses:` pinned to a full commit SHA with a version comment | Pushes to GHCR; writes the `deploy` branch |
| `.github/dependabot.yml` (new, recommended) | Keeps the pins fresh | `github-actions`, `docker` (Dockerfile digest), `docker-compose` (cloudflared). Ignore `ghcr.io/drunikbe/geniusgarage.org` | Opens PRs that pass the same gates |
| `README.md` | Operator docs | Smoke test section points to `deploy/test-image.sh`; CSP and non-root notes | — |

## Recommended Project Structure

```text
.
├── .dockerignore                 # NEW: allowlist; a forgotten asset fails the COPY loudly
├── .github/
│   ├── dependabot.yml            # NEW (recommended): update path for every pin
│   └── workflows/deploy.yml      # lint + PR trigger + test-before-push + SHA pins
├── Dockerfile                    # unprivileged base by digest; COPY page + stylesheet
├── deploy/
│   ├── nginx.conf                # server_tokens off; CSP at server level
│   ├── production/compose.yaml   # cloudflared version pin
│   └── test-image.sh             # NEW: the image contract, one script for CI and humans
├── index.html                    # local stylesheet link, no CDN script
├── styles.css                    # NEW: compiled or hand-written, committed
└── README.md
```

### Structure Rationale

- **`styles.css` next to `index.html`:** One `COPY` line, no `site/` move, no churn in the paths CI and README already name. PROJECT.md puts "a build pipeline for the page" out of scope, so the CSS is committed, not built in the image.
- **`deploy/test-image.sh`:** `deploy/` already holds everything that is not page content. A script (not inline YAML) lets a human run the exact CI check on a laptop and keeps `deploy.yml` readable.
- **Allowlist `.dockerignore`:** The Dockerfile copies named files only, so the image is safe today. The allowlist makes the context small and makes a new asset fail closed: `COPY favicon.ico` errors until the file is also allowed.
- **One workflow file:** `pin` can only `needs:` jobs in the same workflow. A separate `lint.yml` could not block the pin.

## Architectural Patterns

### Pattern 1: Test the exact image, then push it (build → load → test → push → pin)

**What:** Build once with `load: true` into the runner's Docker daemon, tagged with the final GHCR name. Run `deploy/test-image.sh` against it. Then `docker push` that same tag. The `pin` job runs only after the push.
**When to use:** Every run. On `pull_request` the push and login steps are skipped (`if: github.event_name != 'pull_request'`).
**Trade-offs:** The tested image is byte-for-byte the pushed image. The cost: `docker push` from the daemon does not attach the BuildKit provenance attestation that `build-push-action` adds on push. Docker's documented alternative is a second `build-push-action` run with `push: true` that reuses the cache; it is faster for multi-platform builds, but the pushed digest is not proven equal to the tested one. Production is amd64 only, so the single-build pattern costs nothing.

```yaml
- uses: docker/build-push-action@<sha> # v6
  with:
    context: .
    platforms: linux/amd64
    load: true
    tags: ghcr.io/drunikbe/geniusgarage.org:sha-${{ github.sha }}
    cache-from: type=gha
    cache-to: type=gha,mode=max
    build-args: COMMIT_SHA=${{ github.sha }}
- run: deploy/test-image.sh ghcr.io/drunikbe/geniusgarage.org:sha-${{ github.sha }}
- if: github.event_name != 'pull_request'
  run: docker push ghcr.io/drunikbe/geniusgarage.org:sha-${{ github.sha }}
```

### Pattern 2: The image contract test covers what the Swarm healthcheck cannot

**What:** The Swarm gate (start-first, healthcheck, `failure_action: rollback`) catches a container that does not start or does not answer `/`. It does not catch a wrong header, a wrong robots state, a blocked stylesheet or a root process. Those are silent in production. The test turns each of them into a red CI run before the push.
**When to use:** Write it first, against today's image, then extend it in every later phase.
**Trade-offs:** Shell + `curl` + `docker` only; no new dependency. It does not run a browser, so CSP violations inside the page need one manual browser check per CSP change (see Pitfall-linked flags).

Checks, in order of value:

| Check | How | Catches |
|-------|-----|---------|
| Config renders and parses | `docker run --rm IMG nginx -t` and `docker run --rm -e ROBOTS_TAG= IMG nginx -t`. The entrypoint runs the template step only when the first argument is `nginx`, so this form is not vacuous | Template or syntax error |
| Default state fails closed | Run with no env. `/` → 200 and `X-Robots-Tag: noindex, nofollow`; `/robots.txt` → 200 with `Disallow: /` | A change that makes every non-production stack indexable |
| Production state | Run with `-e ROBOTS_TAG=`. `/` → 200, no `X-Robots-Tag`; `/robots.txt` → 404 | Production deindexed by accident |
| Headers on every response type | CSP and the five existing headers on `/`, `/robots.txt` and a 404 path | An `add_header` inside a `location` stripping server-level headers |
| Version hidden | `Server:` header equals `nginx` (no version) | `server_tokens` regression |
| Assets local | `/styles.css` → 200, `text/css`; `index.html` contains no `cdn.tailwindcss.com` | CDN reintroduced; asset missing from the image |
| Non-root | `docker inspect -f '{{.Config.User}}' IMG` is not empty, `root` or `0` | Base swap reverted |
| Healthcheck matches the listen port | `docker exec C wget -qO- http://localhost/` (the HEALTHCHECK command itself) | Port and healthcheck drift: Swarm would roll back every deploy |

### Pattern 3: Fail before the pin

**What:** Every gate sits before the `pin` job. A failed lint, build, test or push leaves the `deploy` branch, and therefore production, as it was.
**When to use:** Always. Never add a step after the pin that can make a pin wrong.
**Trade-offs:** None. This is the property that makes "no staging" safe.

### Pattern 4: Keep port 80, change only the user

**What:** Run nginx as a non-root user and keep `listen 80`. Docker 20.10 and later set `net.ipv4.ip_unprivileged_port_start=0` in every container it creates (not host networking), so a non-root process can bind port 80. The `nginx-unprivileged` README states the same: its 8080 default "is no longer required in Docker 20.03+" (sic; 20.10).
**When to use:** Here, because the Cloudflare hostname target `http://web:80` lives in the Zero Trust dashboard, outside the repo.
**Trade-offs:** Depends on the production Docker Engine being 20.10 or newer with the default sysctl. If it is not, nginx cannot bind, the new task fails, and Swarm rolls back (start-first keeps the old tasks serving). The failure is safe but blocks the phase. A read-only check of the engine version before the merge removes the doubt.

The alternative (listen on 8080) changes four places at once: `deploy/nginx.conf` `listen`, Dockerfile `EXPOSE` and HEALTHCHECK URL, and the live Cloudflare hostname target. No in-repo change can make that switch atomic. If 8080 is ever required, do it in two deploys: (1) still as root, listen on 80 **and** 8080; change the dashboard to `http://web:8080`; (2) go non-root and drop 80.

## Data Flow

### Request Flow (target)

```text
Browser ──HTTPS──► Cloudflare edge ──tunnel──► cloudflared ──http://web:80──► nginx (uid ≠ 0)
   │                                                                              │
   │◄── index.html + server-level headers (CSP, XFO, XCTO, RP, PP, HSTS, [X-Robots-Tag])
   │──► GET /styles.css (same origin; allowed by style-src 'self')
   │──► GET https://umami.lav.ren/script.js (script-src)
   └──► POST https://umami.lav.ren/api/send (connect-src; Umami sends to the script's own host by default)
```

### Delivery Flow (target)

```text
PR ──► lint ∥ build→load→test                         (no push, no pin)
main ──► paths-ignore filter ──► lint ∥ build→load→test→push ──► pin ──► deploy branch
     ──► Arcane Git Sync ──► Swarm rolling update (start-first, healthcheck, rollback)
rollback ──► git revert <pin commit> on deploy ──► Arcane applies the old tag
```

### Which gate catches which defect

| Defect | PR checks | main CI before pin | Swarm health gate | Silent in production |
|--------|-----------|--------------------|-------------------|----------------------|
| Workflow YAML or action SHA wrong | Yes (PR runs its own workflow copy) | Yes (no pin) | — | No |
| Compose file invalid | Yes (lint) | Yes | Arcane refuses the stack | No |
| nginx config error | Yes (test) | Yes | Yes (task fails, rollback) | No |
| Robots switch inverted | Yes (test) | Yes | **No** | **Yes, without the test** |
| Header lost in a location | Yes (test) | Yes | **No** | **Yes, without the test** |
| CSP blocks Umami or styles | Header presence only | Header presence only | **No** | **Yes: needs a browser check** |
| Cloudflare injects a script the CSP blocks | No | No | No | **Yes: live-system check** |
| Non-root cannot bind 80 on prod engine | No (runner differs) | No | Yes (rollback) | No |
| cloudflared tag does not exist | Lint does not resolve tags | No | Yes (pull fails, rollback) | No |

## Suggested Build Order

Each step is one or more pull requests. Each merge deploys. Every step leaves production working if it merges alone.

| # | Step | Files | Image changes? | Depends on | Why here |
|---|------|-------|----------------|------------|----------|
| 1 | **Safety net:** `deploy/test-image.sh` against today's image; build → load → test → push; `pull_request` trigger; `paths-ignore` for `.planning/**` and `.gitignore` | `deploy.yml`, `deploy/test-image.sh`, `README.md` | No (identical image, new tag) | — | Every later step is then tested before the push. GSD commits planning docs (`commit_docs: true`), so the paths filter stops needless production redeploys at once |
| 2 | **CI hardening:** `lint` job (actionlint with shellcheck; stack-file check; guard that production keeps `ROBOTS_TAG: ''`); pin all `uses:` to SHAs; `pin` needs `[lint, build]` | `deploy.yml` | No | 1 | Lint must exist before the SHA edits so it checks them. A wrong SHA fails at job setup, before the pin |
| 3 | **cloudflared pin** | `compose.yaml` | No (stack spec only) | 2 (lint checks the file) | Smallest live effect when the pinned version equals the version running now. Not covered by the image test |
| 4 | **Image hardening:** `.dockerignore`, `server_tokens off`, unprivileged base by digest (base swap and digest pin in one change) | `Dockerfile`, `.dockerignore`, `nginx.conf`, test script | Yes | 1 | The test proves non-root, version hidden and healthcheck before the push. Swap and pin together, so the digest is pinned once |
| 5 | **Local stylesheet** | `index.html`, `styles.css`, `Dockerfile`, `.dockerignore`, test script | Yes (visible) | 1, 4 (allowlist exists) | Must land before the CSP, or the CSP blocks the Tailwind CDN and the page renders unstyled |
| 6 | **CSP** at server level | `nginx.conf`, test script | Yes (header) | 5, plus the live Cloudflare check | Needs zero external style sources first |
| 7 | **Page defects** (with Andrei's consent) | `index.html`, `styles.css`, maybe `favicon.ico` + `.dockerignore` | Yes (visible) | 6 | Removing the inline `style` lets the CSP drop `style-src-attr 'unsafe-inline'` in the same PR |
| 8 | **Dependabot** (recommended) | `.github/dependabot.yml` | No | 2, 3, 4 | Pins without an update path rot; cloudflared support ends about a year after a release |

Steps 2–3 and step 4 are independent once step 1 has landed; they can run in parallel phases. Steps 5 → 6 → 7 are a strict chain.

### CSP shape for step 6

```nginx
add_header Content-Security-Policy "default-src 'self'; script-src 'self' https://umami.lav.ren; connect-src 'self' https://umami.lav.ren; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'" always;
```

- `style-src-attr 'unsafe-inline'` exists only for the link's `style="color: red; text-decoration: underline"`. Without it, `style-src 'self'` blocks the attribute and the link turns from red to `text-red-400` with no underline: a visible change, which the content constraint forbids without consent. Step 7 removes the attribute and this source. The page has no user input, so the interim source adds no practical injection path.
- The value contains no `$`, so envsubst leaves it alone. It goes next to the existing headers, never in a `location`.
- `frame-ancestors 'self'` matches the existing `X-Frame-Options: SAMEORIGIN`.

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| Today (one page, 2 replicas) | None. Cloudflare caches at the edge; nginx serves one file |
| Traffic spike | Cloudflare cache rules absorb it; `replicas` in compose is the only knob, and it is free |
| More pages | Still no build stage until the CSS needs regeneration on every edit; then add a Tailwind build stage in the Dockerfile and test it with the same script |

### Scaling Priorities

1. **First bottleneck:** human review of pins, not traffic. Dependabot (step 8) addresses it.
2. **Second bottleneck:** CI time per change. It stays near one minute; the GHA cache keeps it there.

## Anti-Patterns

### Anti-Pattern 1: CSP before the local stylesheet

**What people do:** Add the CSP first, because it is "one line in nginx.conf".
**Why it's wrong:** The Tailwind Play CDN is a script that injects `<style>` elements at run time. `style-src 'self'` blocks them, and the page renders unstyled in production. The healthcheck stays green, so Swarm keeps the broken page.
**Do this instead:** Steps 5 then 6.

### Anti-Pattern 2: Testing a different image than the one pinned

**What people do:** Run tests on a `:test` build and push from a second build.
**Why it's wrong:** The pin names an image that no test touched.
**Do this instead:** Pattern 1: load, test, push the same tag.

### Anti-Pattern 3: `nginx -t` without the entrypoint step

**What people do:** `docker run --entrypoint nginx IMG -t`, or run `nginx -t` inside a build stage.
**Why it's wrong:** The Dockerfile deletes `conf.d/default.conf`; the template is rendered only by the entrypoint. Without it, `nginx -t` tests an empty `conf.d` and always passes.
**Do this instead:** `docker run --rm IMG nginx -t` (default entrypoint, first argument `nginx`).

### Anti-Pattern 4: Path filters on a required check

**What people do:** Put `paths-ignore` on the `pull_request` trigger and make the check required.
**Why it's wrong:** GitHub leaves a skipped required check "Pending" forever; a planning-only PR can never merge.
**Do this instead:** `paths-ignore` on `push` only. The PR run is about a minute and harmless.

### Anti-Pattern 5: Port change in one merge

**What people do:** Switch nginx to 8080 and update compose and healthcheck in one PR.
**Why it's wrong:** The Cloudflare hostname target `http://web:80` is outside the repo. The deploy and the dashboard edit cannot happen at the same moment, so the site is down in between.
**Do this instead:** Pattern 4 (keep 80), or the two-deploy sequence.

### Anti-Pattern 6: Pinning cloudflared to an arbitrary new version

**What people do:** Pick the newest tag while pinning.
**Why it's wrong:** `:latest` today may already be a different version than the running tasks; the pin PR then silently upgrades the tunnel. The image test does not cover cloudflared.
**Do this instead:** Pin the version the tasks run now (read-only `docker service inspect`), and upgrade in a separate, reviewed PR.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| GHCR | `docker push` from the build job; anonymous pull by Swarm | Package stays public. PR runs never log in or push |
| Arcane Git Sync | Reads `deploy` branch | Unchanged. CI stays the only writer |
| Cloudflare Tunnel | cloudflared dials out; hostname → `http://web:80` | Unchanged when port 80 is kept |
| Cloudflare edge features | May rewrite HTML or inject scripts (Rocket Loader, Web Analytics auto-injection, Zaraz) | Each would be blocked by the CSP. Live check before step 6 |
| Umami (`umami.lav.ren`) | Script + beacon to the same host | CSP names the host in `script-src` and `connect-src`. A host move needs a CSP change |
| Docker Hub (`nginx/nginx-unprivileged`, `cloudflare/cloudflared`) | Pull at build time / at deploy time | Digest pin for the base; the image moved from the `nginxinc` namespace to `nginx` for newer releases, so check the namespace when pinning |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| `Dockerfile` ↔ `deploy/nginx.conf` | `COPY` into `/etc/nginx/templates/`; envsubst at start | The listen port in `nginx.conf`, `EXPOSE` and the HEALTHCHECK URL must agree. The test checks it |
| `Dockerfile` ↔ `.dockerignore` | Context filter | Every `COPY` source must be allowlisted |
| `index.html` ↔ `nginx.conf` CSP | Every external source in the page must be in the CSP | The test greps the page for hosts not in the policy (cheap) |
| `compose.yaml` (main) ↔ pin job | `sed` on `image: ghcr.io/drunikbe/geniusgarage.org:` | Keep that line comment-free. The cloudflared line must not match the pattern |
| `deploy.yml` jobs | `needs:` | `pin` needs `lint` and `build`; nothing runs after `pin` |

## Live-system flags

These changes need something outside the repo. None blocks a merge if handled as listed.

| Change | Live system | What is needed | When |
|--------|-------------|----------------|------|
| PR checks block bad merges | GitHub branch rule / ruleset on `main` | Require `lint` and `build` checks | After step 1. Without it, the PR checks advise but do not block |
| Non-root on port 80 | Production Docker Engine | Read-only check: engine ≥ 20.10, no override of `ip_unprivileged_port_start` | Before step 4 |
| cloudflared pin | Swarm | Read-only: the version the running tasks use | Before step 3 |
| CSP | Cloudflare zone | Read-only: Rocket Loader off, Web Analytics auto-injection off, Zaraz off | Before step 6 |
| CSP | Browser | One load of the locally run image with devtools open: no CSP violations, Umami beacon 2xx | Each CSP change, before merge |
| Port 8080 (only if chosen) | Cloudflare Zero Trust hostname target | Change `http://web:80` → `:8080` between two deploys | Avoided by Pattern 4 |

## Sources

- Repository files read on 2026-11-02: `index.html`, `Dockerfile`, `deploy/nginx.conf`, `deploy/production/compose.yaml`, `.github/workflows/deploy.yml`, `.planning/codebase/ARCHITECTURE.md`, `.planning/codebase/CONCERNS.md`, `.planning/PROJECT.md` — HIGH
- [moby/moby PR #41030](https://github.com/moby/moby/pull/41030) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4308) — default `ip_unprivileged_port_start=0`, milestone 20.10 — MEDIUM (cross-checked with the next source)
- [nginx/docker-nginx-unprivileged README](https://github.com/nginx/docker-nginx-unprivileged) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4338) — 8080 default no longer required on recent Docker; pid in `/tmp`; namespace change; recommends digest pins — MEDIUM
- [nginx docker-entrypoint.sh](https://raw.githubusercontent.com/nginx/docker-nginx/master/entrypoint/docker-entrypoint.sh) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4302) — entrypoint scripts run only when `$1` is `nginx` or `nginx-debug` — MEDIUM
- [Docker docs: Test before push with GitHub Actions](https://docs.docker.com/build/ci/github-actions/test-before-push/) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4332) — load, test, push pattern — MEDIUM
- [Docker docs: docker stack config](https://docs.docker.com/reference/cli/docker/stack/config/) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4342) — renders a stack file with the Swarm loader; whether it needs a manager is not stated — LOW (verify in step 2)
- [Umami tracker configuration](https://docs.umami.is/docs/tracker-configuration) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4341) — data goes to the script's host unless `data-host-url` is set — MEDIUM
- [GitHub docs: troubleshooting required status checks](https://docs.github.com/en/enterprise-server@3.7/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks) — skipped workflows leave required checks pending — MEDIUM
- [centralcsp: style-src-attr](https://centralcsp.com/docs/style-src-attr) — inline `style=` falls back to `style-src` — MEDIUM

---
*Architecture research for: static nginx image with a GitOps pin to Docker Swarm*
*Researched: 2026-11-02*
