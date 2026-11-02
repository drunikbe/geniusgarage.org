# Feature Research

**Domain:** One-page static "pointer" site (geniusgarage.org sends visitors to geniusgarageracing.com), served by nginx in a container on Docker Swarm behind a Cloudflare Tunnel
**Researched:** 2026-11-02
**Confidence:** MEDIUM overall. Behaviour of nginx, the nginx images, CSP and GitHub Actions comes from primary sources (upstream Dockerfiles and scripts, MDN, GitHub docs) and a direct `curl`. The research seam rates all web sources LOW until cross-checked in a build; each claim that a CI run must confirm is marked **[verify in CI]**.

## Plain-language summary (eli14)

The site is a signpost at a crossroads. It has one job: point people to the right town.
This milestone does not repaint the signpost. It bolts it down, checks it before it goes up, and stops it from asking strangers for paint.

- The paint (the styling) now comes from a stranger's shop every time someone looks (the Tailwind CDN). It should come from a tin kept inside the signpost (a local stylesheet).
- A notice on the post should say "only these two suppliers may touch me" (a Content-Security-Policy). That notice only works once the stranger's paint is gone.
- Every bolt and tool gets a serial number (pinned image digests, action SHAs), so a swapped bolt is noticed.
- Before the signpost goes up, a test crew checks it stands, points the right way and wears the right "do not index" label in test and no label in production (pre-deploy checks).
- Today the blast radius is small: one page. In the future a bad unpinned part or a broken config goes straight to production, because there is no staging.

## Feature Landscape

### Table Stakes (Users Expect These)

For a production static site, "users" are the visitors and the operator. Visitors expect the page to load, look right on any device and not make extra failed requests. The operator expects every change to be checked before production and every part to be reproducible.

#### Already in place (keep; tests must lock them)

| Feature | Expected behaviour | Complexity | Notes |
|---------|--------------------|------------|-------|
| Page at `/` with the link to geniusgarageracing.com | `GET /` answers 200 and the body holds `https://geniusgarageracing.com/` | — | Core value. The pre-deploy check must assert the link, not only the status. |
| Security headers at server level | `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS on every response, `always` flag | — | Rule: no `add_header` inside a `location`. Every new header (CSP) goes in the `server` block. |
| Robots switch, fail-closed | Default image: `X-Robots-Tag: noindex, nofollow` and `/robots.txt` 200 `Disallow: /`. `ROBOTS_TAG=''`: no `X-Robots-Tag`, `/robots.txt` 404 | — | Fragile: an empty `add_header` is silently not sent. Only an automated check catches a regression. |
| Container health check | `HEALTHCHECK` with `wget http://localhost/`; Swarm `start-first` + `failure_action: rollback` gates the rollout on it | — | Port 80 inside the container must stay, or the health check and the tunnel target (`http://web:80`, set outside the repo) break. |

#### Active in this milestone

| Feature | Expected behaviour | Complexity | Notes |
|---------|--------------------|------------|-------|
| **Local stylesheet** (replace `cdn.tailwindcss.com`) | The page renders styled from the first paint, with no request to a third-party host for styling. The look matches the legacy page in light and dark mode. | MEDIUM | `cdn.tailwindcss.com` redirects to `/3.4.17` (Tailwind v3 runtime compiler; checked with `curl` 2026-11-02). Tailwind's docs say the Play CDN is "for development purposes only". Exact parity needs Tailwind **v3.4.17** output: v3 Preflight (h1 at inherited size, `body` margin 0), the v3 sRGB palette (`slate-200`, `slate-700`, `red-400`), and `dark:` as `@media (prefers-color-scheme: dark)` (v3 default). Compile once with the v3.4.17 standalone CLI, commit the minified output (a few KB), record the command in a comment at the top of the file. No build step in CI (a build pipeline is out of scope). `Dockerfile` must `COPY` the file. |
| **Content-Security-Policy** | One `Content-Security-Policy` header in the `server` block, `always`. Allows `'self'` and `https://umami.lav.ren` only. Page shows no CSP violation in the browser console. Umami still records the page view and the click event. | LOW (header) / MEDIUM (getting it right) | Umami needs its host in **both** `script-src` (load `script.js`) and `connect-src` (POST to `/api/send` on the script origin). Baseline: `default-src 'none'; script-src 'self' https://umami.lav.ren; connect-src https://umami.lav.ren; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`. `style-src` without `'unsafe-inline'` also blocks inline `style=""` attributes (MDN), so the inline `color: red` on the link is blocked under this policy. Keep `X-Frame-Options` beside `frame-ancestors` for older browsers. |
| **Pinned base image** | `FROM` names a version tag and a digest, for example `nginxinc/nginx-unprivileged:<ver>-alpine@sha256:<digest>`. Two builds of one commit pull the same base. | LOW | `nginx:1-alpine` follows the **mainline** line today. Choose the line on purpose when the tag becomes explicit (mainline or stable), so the pin is not a silent downgrade. |
| **Pinned `cloudflared`** | `cloudflare/cloudflared:<version>` (digest optional) in `deploy/production/compose.yaml`. A `git revert` of a pin commit restores the `cloudflared` version too. | LOW | CI copies the whole compose file to `deploy`, so the `cloudflared` line travels with each pin commit. Update becomes a manual, reviewed change. Cloudflare drops support for old `cloudflared` releases after some time **[verify the current support window]**. |
| **Actions pinned to commit SHAs** | Every `uses:` is `owner/action@<40-hex-sha> # vX.Y.Z`. | LOW | Four actions today: `actions/checkout`, `docker/setup-buildx-action`, `docker/login-action`, `docker/build-push-action`. Any new action (for example a linter) is pinned the same way, and a linter's Docker image is pinned by digest. `docker://rhysd/actionlint:latest` from the actionlint docs would break the rule. |
| **Pre-deploy checks of the built image** | CI builds the image, loads it locally, checks it, and only then pushes and pins. A failing check means no push and no pin: production keeps its current image. | MEDIUM | Checks, all `docker` + `curl` in one shell script: (1) `docker run --rm IMG nginx -t` (the entrypoint renders templates only when `$1` is `nginx`, so this tests the rendered config); (2) start the container, wait for `Health.Status == healthy`; (3) `GET /` 200 and the link is in the body; (4) default env: `X-Robots-Tag: noindex, nofollow` and `/robots.txt` 200 `Disallow: /`; (5) `ROBOTS_TAG=''`: no `X-Robots-Tag`, `/robots.txt` 404. Add assertions as features land: CSP header present, `Server: nginx` with no version, stylesheet 200 `text/css`, `/favicon.ico` not 404, container user not root. The same script replaces the manual smoke test in `README.md`. |
| **Lint of compose and workflow** | CI fails on a schema or syntax error in `deploy/production/compose.yaml` or `.github/workflows/deploy.yml`, before build. | LOW | Compose: `docker compose -f deploy/production/compose.yaml config --quiet` (accepts `deploy:` keys and the external secret). Workflow: `actionlint` at a pinned version; it runs `shellcheck` on `run:` blocks when `shellcheck` is installed (preinstalled on Ubuntu runners). Expect shellcheck findings in the existing `pin` job script. |
| **`paths-ignore` for planning files** | A push that changes only `.planning/**`, `.gitignore` or root `*.md` starts no build and no pin. | LOW | GitHub runs the workflow when **any** changed path is outside `paths-ignore`. A mixed push still builds; that is correct. `workflow_dispatch` is not filtered. |
| **`server_tokens off`** | `Server: nginx` with no version, in headers and on nginx error pages. | LOW | One line in the `server` block. |
| **`.dockerignore`** | The build context holds only the files the image copies. | LOW | Prefer an allow-list (`*` then `!index.html`, `!deploy/nginx.conf`, plus the stylesheet and any icon). A new file stays out of the context by default; a missing file makes `COPY` fail loudly at build. Must be updated in the same change that adds a file to the image. |
| **Unprivileged nginx** | nginx master runs as UID 101, not root. Templates still render. Health check and tunnel still reach port 80. | MEDIUM | Use `nginxinc/nginx-unprivileged` (alpine). Upstream: `USER 101`, `EXPOSE 8080`, pid `/tmp/nginx.pid`, `/etc/nginx` owned `101:0` g+w, `20-envsubst-on-templates.sh` included. The image changes the port to 8080 **only in its own `default.conf`**, which this `Dockerfile` deletes; `deploy/nginx.conf` keeps `listen 80`. Docker ≥ 20.10 sets `net.ipv4.ip_unprivileged_port_start=0` in containers (moby #41030), so UID 101 can bind 80. No source confirms this for Swarm service tasks **[verify in CI and on first rollout]**. A failed bind fails the health check, and `start-first` + `failure_action: rollback` keeps the old tasks serving. An explicit `sysctls:` entry on the `web` service in the compose file is a cheap second guard. |
| **Page fix: `jusfify-center` typo** | Class reads `justify-center`. | LOW | No visible change: the child's `mx-auto` already centres. The stylesheet must contain `justify-center`, so fix the typo **before** the CSS is compiled. Needs Andrei's consent (page edit). |
| **Page fix: inline `color: red` vs `text-red-400`** | One colour declaration only. | LOW | A real choice of colour: `red` (`#ff0000`, what visitors see today) or `red-400` (`#f87171` in v3). Coupled to CSP: the inline attribute must leave the HTML for `style-src 'self'` to hold. Moving `color: red; text-decoration: underline` into the local stylesheet keeps today's look. Needs Andrei's consent. |
| **Page fix: viewport meta** | `<meta name="viewport" content="width=device-width, initial-scale=1">`. Phones render at device width. | LOW | Visible change on phones (text at readable size). No `maximum-scale` or `user-scalable=no`: they block zoom (accessibility). Needs Andrei's consent. |
| **Page fix: `/favicon.ico` 404** | Browsers get no 404 for the icon. | LOW | Three behaviours, one choice: (a) nginx `location = /favicon.ico { access_log off; log_not_found off; return 204; }`, no page change, server headers still apply because the location has no `add_header`; (b) `<link rel="icon" href="data:,">` in the page, which needs `img-src 'self' data:` in the CSP; (c) a real icon file, which is new content and needs an asset from the owner. Option (a) is the smallest. |

### Differentiators (Above the Baseline)

No new product features. These are higher-quality ways to deliver the Active items. Each one is optional.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Push the exact image that was tested | The digest in production is the digest the checks ran against | LOW–MEDIUM | Build with `load: true`, test, then push the same local image (or rebuild from the warm `type=gha` cache, which gives the same layers but not a guaranteed identical digest). Detail belongs in ARCHITECTURE.md. |
| One check script for CI and local use | The README smoke test becomes executable; no drift between manual and CI checks | LOW | `deploy/test-image.sh IMG`. Plain POSIX shell, `curl`, `docker`. No test framework. |
| Guard against new third-party hosts | CI fails if `index.html` references any host other than `umami.lav.ren` and `geniusgarageracing.com` | LOW | One `grep`. Enforces Andrei's "no CDN" standard on future edits. |
| Checks on pull requests, not only on `main` | The PR shows a failing check before merge, instead of after merge but before the pin | MEDIUM | Needs a `pull_request` trigger with no `packages: write` and no `pin` job. The same `paths-ignore` must apply. Not asked; the asked behaviour (gate before the pin) works without it. |
| Workflow security audit (`zizmor`) | Flags unpinned `uses:`, persisted checkout credentials (`artipacked`), broad permissions, cache poisoning, template injection | LOW | Not asked. Complements `actionlint`; may flag the `type=gha` cache in a publishing job **[verify]**. |
| Explicit `sysctls` for port 80 on the `web` service | Removes the one unverified assumption of the unprivileged switch | LOW | `net.ipv4.ip_unprivileged_port_start: 0`. Supported by `docker stack deploy` **[verify for the swarm's Docker version]**. |

### Anti-Features (Do Not Build)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Redesign, new copy, `<meta name="description">`, Open Graph tags, custom 404 page | CONCERNS.md lists missing description and social metadata | New content; out of scope. The page stays as the legacy box served it. | Record as deferred; ask the owner. |
| CSS build pipeline in CI (Node, npm, PostCSS, Tailwind CLI per build) | "Proper" Tailwind setup | Adds a toolchain, a lockfile and a new supply chain for one 27-line page. Out of scope. | Compile once, commit the CSS. Recompile by hand only when classes change. |
| Swap to Tailwind v4 or `@tailwindcss/browser@4` | It is the current Play CDN | Still a runtime compiler from a CDN. v4 uses an OKLCH palette and a new Preflight, so colours and spacing shift. | Tailwind v3.4.17 compiled output, or an equivalent hand-written sheet. |
| SRI hash on the Umami script | Pins third-party code | `umami.lav.ren` is Andrei's own host. Its `script.js` changes on every Umami upgrade, and SRI then silently drops analytics. | CSP host allow-list for `umami.lav.ren`. A local copy of the tracker is deferred (not asked). |
| `'unsafe-inline'` in `script-src` or `style-src` | Quickest way to make a CSP "work" | Removes most of the protection the header gives. | Remove inline styles from the page. If the owner keeps the inline attribute, the narrow fallback is `style-src-attr 'unsafe-inline'` only; style attributes cannot run script. |
| CSP nonces or hashes | Common advice for strict CSP | The page has no inline scripts; nonces need per-response generation that a static nginx does not have. | Host allow-list; no inline code. |
| CSP reporting endpoint (`report-to` / `report-uri`) | See violations from real visitors | A new service to run and store reports; out of repo scope. | Check the console locally (chrome-devtools) before merge; CI asserts the header. |
| `Content-Security-Policy-Report-Only` phase | Safe rollout | Without an endpoint, reports only reach the visitor's console. Costs a second deploy for no data. | Test the enforced policy locally against the built image before merge. |
| Port 8080 inside the container | Default of the unprivileged image | The tunnel target `http://web:80` lives in the Cloudflare dashboard, outside the repo. The health check also targets port 80. | Keep `listen 80` in `deploy/nginx.conf`. |
| `nginx:alpine` + hand-made `USER nginx` | Keeps the official image name | Repeats upstream work: pid path, cache dir ownership, template dir permissions. | `nginxinc/nginx-unprivileged` alpine variant. |
| Browser tests in CI (Playwright, Lighthouse) | "Real" end-to-end checks | Heavy for one static page; slow, flaky, a new toolchain. | `curl` checks against the built container. |
| Automatic dependency updates with auto-merge | Pins go stale | Auto-merge to `main` is an unattended production deploy (no staging). | Deferred: Dependabot or Renovate opening PRs only, if the owner asks. |
| Staging stack, overlay encryption, HSTS preload submission, tunnel/DNS changes | Listed in CONCERNS.md | Out of scope: live systems outside the repo, or not asked. | Leave as recorded concerns. |
| `maximum-scale=1` / `user-scalable=no` in the viewport tag | Seen in copy-paste snippets | Blocks pinch zoom; fails WCAG 1.4.4. | `width=device-width, initial-scale=1` only. |

## Feature Dependencies

```
[Page fix: jusfify-center typo]
    └──must precede──> [Local stylesheet compile]   (CSS must contain justify-center)

[Page fix: inline color decision] ──must precede──> [CSP with style-src 'self']
[Local stylesheet] ─────────────────must precede──> [CSP with style-src 'self']
                                                      (Play CDN injects <style>, which 'self' blocks)

[Favicon option (b) data: link] ──requires──> [CSP img-src data:]
[Favicon option (a) nginx 204] ──requires──> [no add_header in that location]

[Unprivileged nginx] ──must precede──> [Base image digest pin]   (else the base is pinned twice)
[Unprivileged nginx] ──requires──> [listen 80 kept] ──requires──> [unprivileged-port sysctl in Swarm]

[.dockerignore allow-list] ──must change with──> [any new file in the image: stylesheet, icon]

[Pre-deploy check script] ──enhances──> every item above (each lands with its assertion)
[Pre-deploy checks] ──must precede──> [push] ──must precede──> [pin]

[Actions SHA pin] ──applies to──> [new lint actions / linter images]
[paths-ignore] ──must match──> [pull_request trigger, if added]
```

### Dependency Notes

- **CSP requires the local stylesheet:** the Tailwind Play CDN compiles CSS in the browser and injects it as a `<style>` element. `style-src 'self'` blocks that, so the page would render unstyled.
- **CSP requires the inline-colour decision:** `style-src` without `'unsafe-inline'` blocks `style=""` attributes. Today's red link colour and underline come from that attribute.
- **Typo fix before the CSS compile:** the compiler emits only classes it finds in `index.html`. A later typo fix needs a recompile.
- **Unprivileged switch before the digest pin:** the switch changes the `FROM` image. Pinning `nginx:1-alpine` first and then switching produces two reviewed pin changes for one goal.
- **Pre-deploy checks first:** every later change (CSP, unprivileged user, stylesheet, favicon) is safest with the check script already in CI. Each feature adds its own assertion to the script.
- **Linters follow the pinning rule:** a new action or linter image that is not pinned reopens the gap the pinning item closes.

## MVP Definition

### Launch With (this milestone)

- [ ] Pre-deploy check script in CI, before push and pin, covering `nginx -t`, health, `/` 200 + link, both robots states — protects every later change; there is no staging.
- [ ] Lint of compose and workflow — cheapest guard against a config typo reaching production.
- [ ] `paths-ignore` for `.planning/**` and `.gitignore` — stops identical-image pins during planning work.
- [ ] Actions pinned to SHAs, `cloudflared` pinned to a version — closes the CI-token supply-chain gap.
- [ ] Unprivileged nginx, then base image pinned by digest, `server_tokens off`, `.dockerignore` — one image-hardening change set.
- [ ] Page fixes with Andrei's consent (typo, inline colour, viewport, favicon) — unblock the stylesheet and the CSP.
- [ ] Local stylesheet (Tailwind v3.4.17 output, committed) — meets the "no CDN" standard.
- [ ] Content-Security-Policy — last, because it depends on the stylesheet and the inline-colour decision.

### Add After Validation

- [ ] Checks on pull requests — when a failed post-merge check causes friction.
- [ ] `zizmor` workflow audit — when the workflow grows beyond one file.
- [ ] Dependabot/Renovate PRs (no auto-merge) for the digest, `cloudflared` and action SHAs — when a pin goes stale; only if the owner asks.

### Future Consideration

- [ ] Description and social metadata, a real favicon asset — new content; owner decision.
- [ ] Local copy of the Umami tracker — not asked; the host is Andrei's own.
- [ ] Read-only root filesystem for the `web` container — not asked; needs writable `/tmp` and `/var/cache/nginx`.

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Pre-deploy checks (incl. robots states) | HIGH | MEDIUM | P1 |
| Lint compose + workflow | MEDIUM | LOW | P1 |
| `paths-ignore` for planning files | MEDIUM | LOW | P1 |
| Actions SHA pins, `cloudflared` pin | HIGH | LOW | P1 |
| Base image digest pin | HIGH | LOW | P1 |
| Local stylesheet | HIGH | MEDIUM | P1 |
| Content-Security-Policy | HIGH | LOW–MEDIUM | P1 (after stylesheet) |
| Unprivileged nginx | MEDIUM | MEDIUM | P1 |
| `server_tokens off` | LOW | LOW | P1 |
| `.dockerignore` | LOW | LOW | P1 |
| Page fixes (typo, colour, viewport, favicon) | MEDIUM | LOW | P1, gated on consent |
| Push the tested image | MEDIUM | LOW–MEDIUM | P2 |
| Third-party-host guard | MEDIUM | LOW | P2 |
| Checks on pull requests | MEDIUM | MEDIUM | P2 |
| `zizmor` | LOW | LOW | P3 |

**Priority key:**
- P1: in this milestone (owner asked for it)
- P2: optional quality level of a P1 item
- P3: not asked; consider later

## Reference Practice Comparison

No competitor exists for a pointer page. The comparison is against common production practice for static nginx images.

| Feature | Common practice | This repo today | Planned approach |
|---------|-----------------|-----------------|------------------|
| Styling | Prebuilt CSS in the image | Runtime Tailwind v3 from CDN | Committed Tailwind v3.4.17 output |
| CSP | Host allow-list, no `'unsafe-inline'` | None | `'self'` + `umami.lav.ren`, server block |
| Base image | Version tag + digest | `nginx:1-alpine` floating | `nginx-unprivileged` alpine, tag + digest |
| Process user | Non-root | root master | UID 101, `listen 80` kept |
| Actions | Full SHA + version comment | Major tags | Full SHA + version comment |
| Pre-deploy tests | Config test + container smoke test | None (manual README test) | Shell script with `docker` + `curl`, gate before push |
| Config lint | `actionlint`, `docker compose config` | None | Both, pinned |
| Server version | `server_tokens off` | Version exposed | Off |
| Favicon | Icon file or explicit empty response | 404 | Owner choice; 204 by default |

## Sources

- Repo files read 2026-11-02: `index.html`, `Dockerfile`, `deploy/nginx.conf`, `deploy/production/compose.yaml`, `.github/workflows/deploy.yml`, `.planning/PROJECT.md`, `.planning/codebase/CONCERNS.md`
- `curl -sIL https://cdn.tailwindcss.com` (2026-11-02): `302 → /3.4.17`
- [Tailwind CSS: Play CDN](https://tailwindcss.com/docs/installation/play-cdn) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4312) — current Play CDN is v4; "development purposes only"
- [nginx/docker-nginx-unprivileged README](https://raw.githubusercontent.com/nginx/docker-nginx-unprivileged/main/README.md) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4303) — port 8080, pid `/tmp/nginx.pid`
- [nginx-unprivileged stable/alpine-slim Dockerfile](https://raw.githubusercontent.com/nginx/docker-nginx-unprivileged/main/stable/alpine-slim/Dockerfile) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4304) — UID 101, port sed only in `default.conf`, template script included
- [docker-nginx entrypoint](https://raw.githubusercontent.com/nginx/docker-nginx/master/entrypoint/docker-entrypoint.sh) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4302) — scripts run only when `$1` is `nginx`/`nginx-debug`
- [moby/moby PR #41030](https://github.com/moby/moby/pull/41030) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4308) — `ip_unprivileged_port_start=0` default since Docker 20.10
- [Docker forum: non-root user able to bind to port 80](https://forums.docker.com/t/non-root-user-able-to-bind-to-port-80-why/140524) — field report of the same default (LOW)
- [MDN: CSP style-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/style-src) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4334) — inline style attributes blocked
- [GitHub Docs: workflow syntax, paths-ignore](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=2249) — mixed changes still run
- [actionlint usage](https://raw.githubusercontent.com/rhysd/actionlint/main/docs/usage.md) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4300) — download script, Docker image, shellcheck integration
- [zizmor audits](https://docs.zizmor.sh/audits/) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4323)
- [KeepSimpleOSS PR #178](https://github.com/keepsimpleio/KeepSimpleOSS/pull/178) — Umami host needed in `script-src` and `connect-src` (field report, LOW)
- [Umami docs: bypass ad blockers](https://docs.umami.is/docs/bypass-ad-blockers) — collection endpoint `/api/send`

---
*Feature research for: one-page static pointer site on nginx (geniusgarage.org)*
*Researched: 2026-11-02*
