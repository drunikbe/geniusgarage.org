# Pitfalls Research

**Domain:** Hardening a one-page static nginx site on Docker Swarm, with GitOps build-and-pin deploy, a Cloudflare Tunnel and no staging
**Researched:** 2026-11-02
**Confidence:** MEDIUM overall. Repo-specific failure modes are HIGH: they come from the tracked files, the nginx entrypoint source, live probes of production and the GitHub API. Claims that rest only on web search are marked LOW or MEDIUM.

## eli14 summary

The site is a shop window. A merge to `main` changes the glass at once, with no rehearsal. The shop's alarm (the Swarm healthcheck) only checks that the door opens (`GET /` answers 200). Most mistakes in this milestone leave the door open but break the window. Examples: the styling is blocked, the page tells search engines to go away, or the tunnel knocks on a door that moved. The alarm does not ring for these. So the first job is a better alarm: CI tests that check the window, not only the door. Every risky change then lands in small steps behind those tests.

## Evidence collected on 2026-11-02

| Probe | Result | Consequence |
|-------|--------|-------------|
| `curl -sI https://geniusgarage.org/` | 200; HSTS, XFO, nosniff, Referrer-Policy, Permissions-Policy present; no `X-Robots-Tag`; `server: cloudflare` | Production robots switch is correct today. Cloudflare replaces the `Server` header. |
| `curl https://geniusgarage.org/nope` | nginx 404 page with `nginx/1.31.8` in the body | `server_tokens off` matters for the error body, not for the `Server` header. |
| `curl https://geniusgarage.org/robots.txt` | 200, 1248 bytes, Cloudflare managed "content signals" text | The edge answers `robots.txt`, not the origin. Origin tests and edge checks give different results. |
| `curl -sI http://geniusgarage.org/` | 200 over plain HTTP, with HSTS header | No HTTP-to-HTTPS redirect at the edge. |
| hstspreload.org API | status `unknown`; error `redirects.http.no_redirect` | The domain is not preloaded and is not eligible today. |
| `curl -sI https://cdn.tailwindcss.com` | 302 to `/3.4.17` | The live page uses Tailwind v3.4.17. |
| `https://umami.lav.ren/script.js` | Tracker posts with `fetch` to `<script origin>/api/send` | CSP needs `connect-src https://umami.lav.ren`, not only `script-src`. |
| Last "Build and pin" run annotations | Warning: checkout@v4, build-push@v6, login@v3, setup-buildx@v3 "target Node.js 20 but are being forced to run on Node.js 24" | All four current majors are Node 20 era. |
| `gh api …/branches/deploy/protection` | 404 "Branch not protected" | Any holder of write access can push to the branch that Git Sync applies. |
| nginx `20-envsubst-on-templates.sh` (source) | Output dir not writable: logs `ERROR` and `return 0` | A permission mistake does not stop the container. nginx starts with no server block. |
| `docker-entrypoint.sh` (source) | Runs `/docker-entrypoint.d/` only when `$1` is `nginx` or `nginx-debug` | `--entrypoint nginx … -t` skips template rendering. |
| `nginxinc/nginx-unprivileged` Dockerfile | `USER 101`; `/etc/nginx` and `/var/cache/nginx` owned by 101; pid in `/tmp`; default.conf on 8080 | The unprivileged image works with the template mechanism. The plain image with `USER nginx` does not. |
| Docker Hub tags | `nginxinc/nginx-unprivileged:1-alpine` exists; `cloudflare/cloudflared` has `2026.10.7`, plus build tags such as `2002-872b241f9487-arm64` | Tag choice for pins. Arch-suffixed tags exist and must not be pinned. |

## The core risk: healthy-but-wrong

The Swarm gate (`update_config.failure_action: rollback`) reacts only to the image `HEALTHCHECK`, which runs `wget http://localhost/`. A deploy that answers 200 on `/` stays in production, whatever else is broken. Most pitfalls below are of this kind. A failure that stops nginx (bad config, port bind error) is safer: Swarm rolls back. Even then, the `deploy` branch names the failed image while the swarm runs the earlier one.

Rule for every phase: a CI test must check the property the change protects. A 200 on `/` proves almost nothing.

## Critical Pitfalls

### Pitfall 1: Tests run after merge, not before

**What goes wrong:**
The CI tests go into the `push: main` workflow only. A pull request then gets CodeQL and nothing else. A bad change is found only after it is on `main`. Production is safe if the test gates the pin, but `main` is red and the fix is a second rushed merge to production.
A second error: the `pull_request` trigger is added to the existing workflow without a gate on `push:` and on the pin job. PR builds then push images to GHCR. Fork PRs fail, because their token is read-only.

**Why it happens:**
The workflow today has one trigger (`push` to `main`). Adding tests to the existing `build` job is the shortest diff.

**How to avoid:**
- Order the build job as: build with `load: true` → test the loaded image → push → pin. Never test after `push: true`.
- Run the same build-and-test steps on `pull_request`, with `push: ${{ github.event_name == 'push' }}`. Keep `pin` limited to `main` (the existing `if: github.ref_name == 'main'` holds; on a PR the ref name is `<n>/merge`).
- Never use `pull_request_target`. The repo is public.

**Warning signs:**
A PR page shows only CodeQL checks. GHCR receives `sha-` tags from PR runs.

**Phase to address:** CI safety net (first phase; every later phase depends on it).

---

### Pitfall 2: `nginx -t` passes on an empty config

**What goes wrong:**
CI runs `docker run --entrypoint nginx <image> -t`. The entrypoint scripts do not run, so the template is not rendered. `/etc/nginx/conf.d/` is empty (the Dockerfile removes `default.conf`). `nginx -t` checks only the main `nginx.conf` and passes. The check is green for any template, including a broken one.
The reverse error also occurs: CI runs `nginx -t` against the raw template file. `${ROBOTS_TAG}` is then an unknown nginx variable, and the check fails for a correct file.

**Why it happens:**
The official image's `docker-entrypoint.sh` renders templates only when the first argument is `nginx` or `nginx-debug` (verified in source).

**How to avoid:**
Run `docker run --rm <image> nginx -t`, with no `--entrypoint` override. Then assert that the output contains `20-envsubst-on-templates.sh: Running envsubst`. Run it twice: once with the image default, once with `-e ROBOTS_TAG=`.

**Warning signs:**
The `nginx -t` step passes in under a second with no "envsubst" line in its log.

**Phase to address:** CI safety net.

---

### Pitfall 3: The robots switch flips without an error

**What goes wrong:**
Production loses its empty `ROBOTS_TAG` and becomes `noindex, nofollow`. The site drops out of search over the following days. Nothing fails: the page still answers 200. Three routes lead there:
1. A YAML formatter or linter rewrites `ROBOTS_TAG: ''` in `deploy/production/compose.yaml` to `ROBOTS_TAG:` (null). Compose treats a key with no value as "take it from the shell". The shell has no such variable, so the container does not get it, and the image default `noindex, nofollow` applies. (MEDIUM: Compose spec behaviour for value-less keys.)
2. A CI or README test runs `docker run -e ROBOTS_TAG …` without `=`. That copies the runner's variable, which is unset, so the test exercises the default state while its author thinks it tests the empty state.
3. A new `add_header` goes into a `location` block, for example a `Cache-Control` header for the new stylesheet. nginx then drops every server-level header in that location, `X-Robots-Tag` and HSTS included.

**Why it happens:**
The switch depends on the difference between an empty string and an absent value. YAML, Docker CLI and nginx each treat that difference in their own way.

**How to avoid:**
- CI test, default state: `X-Robots-Tag: noindex, nofollow` present on `/`, and `/robots.txt` answers 200 with `Disallow: /`.
- CI test, `-e ROBOTS_TAG=` (with the `=`): no `X-Robots-Tag` header, and `/robots.txt` answers 404.
- CI test on the compose file: `docker compose -f deploy/production/compose.yaml config --format json | jq -e '.services.web.environment.ROBOTS_TAG == ""'`.
- CI test on the config: no `add_header` inside any `location` block (`grep` on the template). For cache headers, use `expires`. It is a separate directive and does not reset `add_header` inheritance.
- Do not run a formatter on `deploy/production/compose.yaml`.

**Warning signs:**
`curl -sI https://geniusgarage.org/ | grep -i x-robots-tag` returns a line. Search Console reports "Excluded by noindex".

**Phase to address:** CI safety net (tests). Every later phase must keep them green.

---

### Pitfall 4: Unprivileged nginx moves the port the tunnel uses

**What goes wrong:**
The switch to `nginxinc/nginx-unprivileged` brings its convention of port 8080. The template changes to `listen 8080` and the healthcheck to `localhost:8080`. The container is healthy, so Swarm keeps it. But the public hostnames in the Zero Trust dashboard point to `http://web:80`. That setting lives outside the repo. Cloudflare answers 502 for every visitor, and nothing in CI or Swarm sees it.

**Why it happens:**
Unprivileged-image guides all say "use 8080". The tunnel target is not in any file this repo holds.

**How to avoid:**
- Keep `listen 80` and `listen [::]:80`. Docker sets `net.ipv4.ip_unprivileged_port_start=0` in each container's network namespace (moby PR 41030, Docker 20.10 and later), so UID 101 can bind port 80. Our template replaces the image's 8080 `default.conf`, so the image default does not apply. (MEDIUM: the forum and blog sources agree; confirm the swarm nodes run Docker 20.10 or later and are not rootless.)
- Make the CI start test run the container as built (no `--user` override) and assert that port 80 answers. A bind failure then shows in CI, not in production.
- If port 8080 is ever required, use expand and contract: (1) listen on 80 and 8080, (2) change the dashboard target to `:8080`, (3) remove 80 in a later merge.

**Warning signs:**
`https://geniusgarage.org/` returns a Cloudflare 502 or 1033 page while `docker service ps geniusgarage_web` shows healthy tasks.

**Phase to address:** nginx hardening (unprivileged). Record the port decision in the phase plan.

---

### Pitfall 5: A non-root container starts with no server block, or stays root

**What goes wrong:**
Variant A: `USER nginx` is added to the current `nginx:1-alpine` image. The envsubst script cannot write `/etc/nginx/conf.d`. It logs `ERROR … not writable` and returns 0 (verified in source). The pid file `/var/run/nginx.pid` and `/var/cache/nginx` are also not writable. nginx fails to start, or starts with no `server` block and listens nowhere.
Variant B: the base becomes `nginxinc/nginx-unprivileged`. A `USER root` line is added for a `RUN` step and is never reset. The container runs as root again. Every test passes.

**Why it happens:**
The plain image is built to start as root and drop to `nginx` workers. The unprivileged image sets `USER 101` and owns `/etc/nginx` as 101, so `RUN rm /etc/nginx/conf.d/default.conf` works without `USER root`.

**How to avoid:**
- Use `nginxinc/nginx-unprivileged:1-alpine` (same mainline 1.x line as today; production shows `nginx/1.31.8`). Do not add `USER` lines.
- CI asserts `docker inspect -f '{{.Config.User}}' <image>` is `101`, and that the running master process is not UID 0.
- CI asserts the container logs contain `Running envsubst on /etc/nginx/templates/default.conf.template`.

**Warning signs:**
The container log shows `not writable`. `docker exec <c> ps -o user,comm` shows `root` for the nginx master.

**Phase to address:** nginx hardening (unprivileged).

---

### Pitfall 6: The CSP blocks the page's own styling or analytics

**What goes wrong:**
- `style-src 'self'` blocks the inline `style="color: red; text-decoration: underline"` on the link. The link loses its red colour and underline. The page still answers 200.
- `script-src` lists `https://umami.lav.ren` but `connect-src` does not. The tracker loads, but its `fetch` to `https://umami.lav.ren/api/send` is blocked. Page views and the "clicked on geniusgarageracing" event stop. The page looks normal, so only the Umami dashboard shows it.
- The CSP lands before the Tailwind CDN is removed. The Play CDN injects a `<style>` element at run time and loads from `cdn.tailwindcss.com`. Both are blocked, and the page renders unstyled.

**Why it happens:**
CSP failures show only in a browser console. curl-based tests and the healthcheck cannot see them.

**How to avoid:**
- Order: the local stylesheet ships first; the CSP ships after it.
- Move the inline style into the local stylesheet with the same values (`color: red; text-decoration: underline`). The visible result stays the same, so no content consent is needed. Removing `color: red` in favour of `text-red-400` changes the colour, and that change needs Andrei's consent. Avoid `'unsafe-inline'`. Avoid `'unsafe-hashes'` with an attribute hash: it is fragile and gives no gain over a stylesheet rule.
- Use a policy of this shape, at server level, with `always`:
  `default-src 'self'; script-src 'self' https://umami.lav.ren; connect-src 'self' https://umami.lav.ren; style-src 'self'; img-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`.
- Ship it first as `Content-Security-Policy-Report-Only` for one deploy. Load production in a browser (chrome-devtools MCP, light and dark scheme), click the link, and read the console for violations. Then switch to the enforcing header in a second merge.
- CI check on `index.html`: no `style=` attribute, no inline `<script>` without `src`, and no external host other than `umami.lav.ren` and the outbound link target.
- If the Umami tag ever gets `data-host-url` with another host, `connect-src` must change with it.

**Warning signs:**
The browser console shows `Refused to apply inline style` or `Refused to connect`. Umami shows zero views after a deploy.

**Phase to address:** CSP phase, which must follow the local-stylesheet phase.

---

### Pitfall 7: The local stylesheet does not reproduce the Play CDN output

**What goes wrong:**
The page looks different after the CDN is removed:
- No Preflight. The CDN injects Tailwind's base reset. Without it the font becomes the browser serif default, `<h1>` becomes large and bold, and the body gets an 8 px margin. With `min-h-[100vh]`, that margin adds a vertical scrollbar.
- Dark mode is lost. The v3 Play CDN uses `darkMode: 'media'`, so `dark:bg-slate-700 dark:text-white` follows the visitor's system theme. A build or hand-written file with the `.dark` class strategy never matches. Dark-theme visitors get the light page.
- The wrong major version. The live page uses v3.4.17 (verified). Tailwind v4 defines colours in `oklch()` and changes Preflight details. `slate-200`, `slate-700` and `red-400` then render slightly differently from the legacy page.
- An empty build. The Tailwind v3 CLI with no `content: ['./index.html']` emits Preflight only. The page loses its layout and colours, with no error.

**Why it happens:**
The Play CDN hides its configuration. People copy a v4 quick-start or a class-strategy snippet.

**How to avoid:**
- Choose one of two ways and record it: (a) a small hand-written stylesheet with v3.4.17 values (`#e2e8f0`, `#334155`, `#f87171`, `#fff`) and the Preflight rules the page needs; or (b) a one-time build with the Tailwind v3.4.17 standalone CLI, committed as a file. Way (a) is smaller and needs no build tool in the repo, which keeps "no build pipeline" out of scope.
- Use `@media (prefers-color-scheme: dark)` for the dark rules.
- Compare screenshots of the old and new page in light and dark scheme at desktop width before merge (chrome-devtools MCP emulation, page served from the CI-built image locally).

**Warning signs:**
A serif heading, a scrollbar on an empty page, or no change between light and dark emulation.

**Phase to address:** Local stylesheet phase.

---

### Pitfall 8: The new stylesheet is missing from the image or is served wrong

**What goes wrong:**
`/` still answers 200, but `/styles.css` answers 404 or is blocked:
- The Dockerfile copies only `index.html`. The new file is not copied.
- A `.dockerignore` in allowlist form (`*` then `!index.html`) omits the stylesheet.
- The file has a wrong extension or MIME type. With `X-Content-Type-Options: nosniff`, browsers refuse a stylesheet not served as `text/css`.

**Why it happens:**
The healthcheck and a test of `/` do not touch the stylesheet.

**How to avoid:**
CI asserts that `/styles.css` (or the chosen name) answers 200 with `Content-Type: text/css` and carries the server-level headers. Add the `.dockerignore` in the same phase as the stylesheet, or after it, and test them together.

**Warning signs:**
The browser network panel shows a 404 or a "MIME type" error for the stylesheet.

**Phase to address:** Local stylesheet phase (COPY and test). nginx hardening phase (`.dockerignore`).

---

### Pitfall 9: Mixed versions during the rolling update serve unstyled pages

**What goes wrong:**
`web` has two replicas with `order: start-first`, and the tunnel spreads requests across them. For tens of seconds, a visitor can get the new `index.html` from a new task and then request `/styles.css` from an old task, which answers 404. Cloudflare caches a 404 for a cacheable extension for 3 minutes by default when the origin sends no cache headers (MEDIUM, Cloudflare default-cache docs). One unlucky request can then serve unstyled pages from that Cloudflare location for 3 minutes.

**Why it happens:**
Asset and HTML change in the same deploy. Old and new tasks run at the same time by design.

**How to avoid:**
Ship it in two merges: (1) add the stylesheet to the image, with no reference to it; (2) reference it from `index.html` and remove the CDN script. Each merge is a separate deploy. Use the same rule for any later asset rename.

**Warning signs:**
`cf-cache-status: HIT` on a 404 for the stylesheet.

**Phase to address:** Local stylesheet phase (plan the two merges).

---

### Pitfall 10: A compose-only change never reaches production

**What goes wrong:**
The `cloudflared` version pin lives in `deploy/production/compose.yaml`. That file reaches the `deploy` branch only through the pin job, which renders it from `main`. If `paths-ignore` grows to cover `deploy/**` ("it does not change the image"), the `cloudflared` pin merges but never deploys. `main` and `deploy` drift, and nobody sees it.
The opposite mistake is safe but wasteful: ignoring too little, so `.planning/**` changes rebuild and re-pin an identical page.

**Why it happens:**
`paths-ignore` reads as "do not build the image", but this workflow also publishes the compose file.

**How to avoid:**
- Ignore only paths that change neither the image nor the compose file: `'*.md'`, `'.planning/**'`, `'.gitignore'`. Never ignore `Dockerfile`, `.dockerignore`, `index.html`, `deploy/**`, `.github/**` or any asset.
- Remember the rule: GitHub skips the run only if every changed file matches a `paths-ignore` pattern. A push that changes `.planning/STATE.md` and `index.html` still builds. That is correct.
- `workflow_dispatch` ignores path filters, so a manual run stays the escape route.
- If PR checks become required in branch protection, a workflow skipped by a path filter leaves its required check "Pending" and blocks the merge (MEDIUM, GitHub docs). Use a separate always-running job, or do not mark path-filtered workflows as required.

**Warning signs:**
The newest pin commit on `deploy` is older than the newest non-ignored commit on `main`. Compare `git log -1 origin/deploy` with `git log -1 origin/main -- . ':!*.md' ':!.planning' ':!.gitignore'`.

**Phase to address:** CI safety net (paths-ignore) and the pins phase (`cloudflared`).

---

### Pitfall 11: Pinned versions go stale, or pin the wrong artifact

**What goes wrong:**
- Base image: someone pins the `linux/amd64` manifest digest instead of the multi-arch index digest. CI still builds. Local builds on Andrei's arm64 Mac then run amd64 under emulation or fail on `RUN`. Update bots also track the index digest, so the pin diverges from their PRs.
- `cloudflared`: someone pins an arch-suffixed tag such as `2002-872b241f9487-arm64`. The binary does not run on the amd64 nodes. `cloudflared` has no healthcheck, so Swarm cannot gate the update. If both connectors crash after the old ones stop, ingress is down.
- `cloudflared` ages out. Cloudflare supports versions within one year of the newest release and allows breaking changes for older ones (LOW: mirrors of the cloudflared README). A pin that nobody bumps can break the tunnel on a site that nobody touches. With `:latest`, this risk did not exist. The pin trades it for reproducibility.
- Actions: someone takes the SHA from `git ls-remote` for an annotated tag. That is the tag object, not the commit; use the peeled `^{}` commit. Or the SHA exists only in a fork: GitHub resolves fork-network commits through the parent repo (impostor commits; MEDIUM, Chainguard and zizmor).
- Actions: someone pins SHAs of the current majors (checkout v4, setup-buildx v3, login v3, build-push v6). These target Node 20 and already run with a forced-Node-24 warning (verified in the last run). Current releases are checkout v7.0.1, setup-buildx v4.4.1, login v4.7.0 and build-push v7.4.0, all on Node 24.

**Why it happens:**
Pinning is a one-time edit. Without an update path, every pin starts to age on the day it lands.

**How to avoid:**
- Base image: take the digest from `docker buildx imagetools inspect nginxinc/nginx-unprivileged:1-alpine` (top-level `Digest:`). Write `FROM nginxinc/nginx-unprivileged:1-alpine@sha256:<index digest>`. Keep the tag for humans and update bots.
- `cloudflared`: pin the date version, for example `cloudflare/cloudflared:2026.10.7`, optionally with its index digest. Never pin a tag with `-arm64`, `-amd64` or a build-hash prefix.
- Actions: resolve each SHA from the upstream tag with `gh api repos/<owner>/<repo>/git/ref/tags/<tag>` (peel annotated tags). Write `uses: owner/repo@<40-char sha> # vX.Y.Z`. Check with zizmor's online `impostor-commit` audit or `pinact`.
- Bump the action majors in their own merge, not together with other changes. checkout v6 moved persisted credentials to a separate file. The pin job's `git fetch` and `git push` depend on those credentials, so the first run after the bump must show a pin commit on `deploy`. A failed pin leaves production unchanged, so this is safe, but it must be checked.
- Add `.github/dependabot.yml` with the `github-actions`, `docker` (Dockerfile) and `docker-compose` (`/deploy/production`) ecosystems (MEDIUM: Dependabot lists `docker-compose` as supported). Every Dependabot PR is a production deploy when merged, so it needs the PR-time tests from Pitfall 1.

**Warning signs:**
"Node.js 20 is deprecated" annotations. A `cloudflared` pin older than 9 months. Dependabot PRs that touch a different digest from the one in the repo.

**Phase to address:** Pins phase, after the CI safety net exists.

---

### Pitfall 12: The HSTS preload commitment is made by accident

**What goes wrong:**
The header already sends `max-age=31536000; includeSubDomains; preload`. Today the domain is not preloaded, and it is not eligible: plain HTTP answers 200 with no redirect (verified). Once someone turns on Cloudflare "Always Use HTTPS", the domain becomes eligible. Anyone, not only the owner, can then submit it at hstspreload.org. After that, every subdomain of `geniusgarage.org` is HTTPS-only in browsers. Removal takes months to reach users.
A second trap: a fix for the HTTP gap at the origin, such as `if ($http_x_forwarded_proto != "https") { return 301 … }`. The healthcheck and CI curls come from `localhost` with no such header. They get a 301, `wget` follows it to `https://localhost/` and fails. Swarm marks the task unhealthy and rolls back. The CI test fails too, which is the better case.

**Why it happens:**
The `preload` token reads as harmless decoration. The HTTP redirect belongs to the Cloudflare zone, which is outside the repo.

**How to avoid:**
- Treat preload as an explicit decision for Andrei. If preload is not wanted, remove the `preload` token now: that is harmless while the domain is not on the list. If it is wanted, keep it and list the outside-repo steps (Always Use HTTPS, then submission).
- Keep `includeSubDomains` only if no subdomain will ever need plain HTTP.
- Put the HTTP-to-HTTPS redirect at the Cloudflare edge (outside the repo), not in nginx.
- Do not also turn on Cloudflare's edge HSTS. Two different `Strict-Transport-Security` headers confuse browsers; they apply the first one.

**Warning signs:**
hstspreload.org status changes from `unknown` to `pending`.

**Phase to address:** A decision item in the nginx hardening phase. No code change is required unless Andrei chooses one.

## Moderate Pitfalls

### `server_tokens off` tested at the wrong layer
The `Server` header through Cloudflare already reads `cloudflare`. Only the nginx error body shows the version (`nginx/1.31.8`, verified). A test that checks the `Server` header at the edge passes before and after the change. Test at the origin in CI: the 404 body must not contain `nginx/`.

### Envsubst replaces new `$` variables
The template is rendered with `envsubst` for every variable defined in the container environment. A new nginx line that uses a variable with the same name as an environment variable (for example `$HOSTNAME`, `$HOME`, `$PATH`, `$NGINX_VERSION`) is replaced at start. Use lowercase nginx variables only, and keep `${ROBOTS_TAG}` as the only intended placeholder. A CI test can `grep` the rendered `/etc/nginx/conf.d/default.conf` for the expected lines.

### Readiness races in CI
`curl` right after `docker run -d` fails before nginx listens. Wait for the container health status (`docker inspect -f '{{.State.Health.Status}}'` in a loop, with a timeout) or use `curl --retry 10 --retry-connrefused`. Never use `sleep 2`.

### Tested image differs from pushed image
If CI builds once to test and builds again to push, the second build depends on the cache. Push the tested image (`docker push` of the loaded tag), or make the push step a full cache hit and accept a different config digest with identical layers. Do not change build arguments between the two builds.

### actionlint and shellcheck findings in the pin script
actionlint runs shellcheck on `run:` blocks and can flag the existing pin script. Fix the findings or suppress them in a separate merge. Do not refactor the pin logic in the same merge that adds linting: the pin job is the deploy.

### Compose lint misses Swarm semantics
`docker compose config -q` accepts the file but does not check Swarm-only behaviour. It also does not check the pin pattern. Add a `grep -cE '^[[:space:]]*image: ghcr.io/drunikbe/geniusgarage.org:' deploy/production/compose.yaml` equal to 1. That is the same rule the pin `sed` depends on.

### Swarm rollback leaves git and runtime out of step
When Swarm rolls a failed update back, `deploy` still names the failed `sha-`. What Arcane Git Sync does next (re-apply, or wait for a new commit) is outside this repo and is not known. After any rollback, `git revert` the pin commit on `deploy` so that git matches the running state.

### Edge `robots.txt` differs from origin `robots.txt`
The production edge answers `robots.txt` with Cloudflare's managed content-signals text (200, verified). A post-deploy check that expects the origin's 404 fails on production. Test the switch at the origin in CI only. A production check may assert only that the edge text contains no `Disallow: /`.

## Minor Pitfalls

### Browser caching of a fixed stylesheet name
nginx sends `Last-Modified` and no `Cache-Control`. Browsers then cache the stylesheet by heuristic, for hours or days. A later style change reaches returning visitors late. Version the file name (`styles.<hash>.css`) or the URL (`?v=<n>`) when its content changes. If cache headers are needed, use `expires` in the server block, never `add_header` in a `location`.

### `.dockerignore` denylist misses `.git`
The point of `.dockerignore` here is build speed and hygiene. The image copies named files only. Exclude `.git`, `.github`, `.planning` and `*.md`. Do not exclude `deploy/`, because the Dockerfile copies `deploy/nginx.conf`. A wrong pattern fails the build loudly, so it cannot reach production.

### The `ubuntu-latest` runner image changes
The last run carried a notice that `ubuntu-latest` moves to Ubuntu 26 from 2026-10-19. Docker, Compose and `jq` versions on the runner change with it. Pin `runs-on: ubuntu-24.04` (or 26.04) only if a test depends on a tool version.

### The `deploy` branch has no protection
Verified: `deploy` is not protected. A mistaken hand push goes straight to production through Git Sync. Branch rules are GitHub settings outside the repo files. Record the recommendation for Andrei, and allow the Actions bot to push.

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Hand-written stylesheet instead of a Tailwind build | No build tool, smallest diff, easy review | Each class change in `index.html` needs a matching CSS edit | Always, for this one page; add a CI `grep` that each class in `index.html` has a rule |
| Commit a Tailwind CLI output file | Exact v3.4.17 output | The file drifts from `index.html` with no check | Only with a CI step that rebuilds and diffs |
| `'unsafe-inline'` in `style-src` | Keeps the inline `style=` | Most of the CSP value for styles is lost | Never; move the style into the stylesheet |
| Pin without Dependabot | One edit | Pins age; `cloudflared` can pass the one-year window | Only with a dated reminder in the vault |
| Tests only on `push: main` | No PR wiring | Failures found after merge; `main` red | Never once Dependabot PRs exist |
| CSP enforcing on first deploy | One merge instead of two | A violation reaches every visitor at once | Never with no staging; use Report-Only first |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Cloudflare Tunnel | Change the origin port in the repo and forget the dashboard target `http://web:80` | Keep port 80; any port change uses expand and contract with the dashboard |
| Cloudflare cache | Assume a 404 is not cached | 404 on a cacheable extension is cached 3 min by default; ship assets before references |
| Cloudflare zone features | Enable Rocket Loader, Web Analytics auto-inject or Zaraz after CSP lands | These inject scripts that a strict CSP blocks; check the zone before enforcing; today no injection is present (verified) |
| Cloudflare managed robots.txt | Test the robots switch at the edge | Test at the origin in CI; the edge serves Cloudflare's text |
| Umami | Allow the script host in `script-src` only | Also allow it in `connect-src`; the tracker posts to `/api/send` on the script's host |
| nginx image entrypoint | Override `--entrypoint` in tests | Use `nginx` as the first argument so templates render |
| Arcane Git Sync | Edit `deploy` by hand to "fix" a pin | CI is the only writer; rollback is `git revert` on `deploy` |
| GHCR | New workflow step that changes package visibility or pushes from PRs | Push only from `push` events on `main`; package stays public |
| Dependabot | Merge a digest bump because "it is only a digest" | Every merge is a deploy; it must pass the PR-time image tests |

## Performance Traps

Scale is not a concern: one page, two replicas, one stylesheet. The only traps are rollout-time and cache-time effects, covered in Pitfall 9 and the stylesheet-caching item. Removing the render-blocking Play CDN script is a net performance gain. The stylesheet is likely below `gzip_min_length 1024`, so it is sent uncompressed. That is acceptable.

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Action pinned to an unverified SHA | Impostor commit from a fork runs with `packages: write` and `contents: write` | Resolve from the upstream tag; zizmor `impostor-commit` or `pinact` check |
| `pull_request_target` to get secrets on PRs | Fork code runs with write tokens in a public repo | Use `pull_request` only; PR runs never push or pin |
| CSP with `https:` or `*` in `script-src` | Allows any host, so the policy blocks nothing | Name `https://umami.lav.ren` only |
| Fixing HTTP at the origin with `X-Forwarded-Proto` logic | Breaks the healthcheck; spoofable header | Redirect at the Cloudflare edge |
| `USER root` left in the Dockerfile | "Unprivileged" phase ships a root container | CI asserts `Config.User` is `101` |
| Unprotected `deploy` branch | A hand push deploys untested config | Branch rule allowing only the Actions bot (outside repo; recommend to Andrei) |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Dark mode lost in the stylesheet | Dark-theme visitors see the light page | `prefers-color-scheme: dark` media rules; compare both schemes |
| Link colour changes from `red` to `#f87171` | Visible change to the legacy page without consent | Keep `color: red` until Andrei consents to the defect fix |
| Viewport meta added without a check | The page scales differently on phones | Part of the consent-gated defect phase; check on a mobile emulation |
| Favicon fix adds a new asset | Same mixed-version 404 risk as the stylesheet | Ship the icon file before the `<link rel="icon">` |

## "Looks Done But Isn't" Checklist

- [ ] **CI tests:** run on `pull_request` as well as on `push`, and run before `push: true`. Verify on a PR page.
- [ ] **`nginx -t`:** the log shows the envsubst line. Verify the step is not run with `--entrypoint`.
- [ ] **Robots switch:** both states tested at the origin; the compose file asserts `ROBOTS_TAG == ""` as a string.
- [ ] **Local stylesheet:** Preflight present, dark scheme works, `/styles.css` is 200 `text/css`, CDN script removed, the asset shipped one deploy before the reference.
- [ ] **CSP:** Report-Only deploy checked in a real browser (both schemes, link click) before enforcing; `connect-src` includes Umami; no inline `style=` left.
- [ ] **Unprivileged:** `Config.User` is `101`; still `listen 80`; healthcheck URL unchanged; tunnel answers after deploy.
- [ ] **Pins:** base image index digest (not per-platform); `cloudflared` date tag (no arch suffix); action SHAs verified upstream, with version comments; Dependabot configured.
- [ ] **Action major bumps:** the first run after the bump wrote a pin commit on `deploy`.
- [ ] **paths-ignore:** a `.planning/`-only commit skips the run; a compose-only commit still pins.
- [ ] **server_tokens:** the origin 404 body has no `nginx/` string.
- [ ] **After each merge:** `curl -sI https://geniusgarage.org/` shows the expected headers and no `X-Robots-Tag`; Umami records the visit.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Healthy-but-wrong deploy (CSP, CSS, robots) | LOW | `git revert` the pin commit on `deploy`; Git Sync applies the earlier `sha-`; then fix on `main` by PR |
| Tunnel 502 after a port change | LOW (if found fast) | Revert the pin on `deploy`; the old image listens on 80 again. Do not change the dashboard as a fix during an incident |
| Production deindexed (robots) | MEDIUM | Revert the pin; request re-crawl in Search Console; recovery of rankings takes days |
| `cloudflared` crash-loop after a pin | LOW | Revert the pin commit on `deploy` (it carries the compose file with the old `cloudflared` tag) |
| Pin job fails after an action bump | LOW | Production is unchanged; revert the bump on `main`; nothing to roll back |
| Rolled back by Swarm, `deploy` names failed sha | LOW | `git revert` the pin commit so git matches the runtime |
| Domain submitted to HSTS preload by mistake | HIGH | Removal request at hstspreload.org; months until browsers ship the removal; keep HTTPS on every subdomain meanwhile |
| Earlier `sha-` tag deleted from GHCR | MEDIUM | Revert is impossible for that tag; rebuild the earlier commit with `workflow_dispatch` on a branch, then pin by a reviewed change |

## Pitfall-to-Phase Mapping

Phase names are suggestions for the roadmapper. Order matters: the CI safety net comes first, and the CSP comes after the local stylesheet.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1 Tests after merge | CI safety net | PR shows the image-test check; GHCR has no PR-built tags |
| 2 False-green `nginx -t` | CI safety net | Step log contains `Running envsubst` |
| 3 Robots switch | CI safety net | Origin tests for both states; compose `jq` assertion |
| 10 paths-ignore scope | CI safety net | `.planning/`-only push skipped; compose-only push pinned |
| 11 Stale or wrong pins | Pins (after CI safety net) | `imagetools inspect` digest matches; zizmor clean; Dependabot PRs open |
| 7 Stylesheet fidelity | Local stylesheet | Screenshot comparison, light and dark |
| 8 Stylesheet missing | Local stylesheet | CI asserts 200 `text/css` |
| 9 Mixed-version rollout | Local stylesheet | Two merges: asset first, reference second |
| 6 CSP breaks style or analytics | CSP (after local stylesheet) | Report-Only deploy with a clean console; Umami records views |
| 4 Port move breaks tunnel | nginx hardening | `listen 80` kept; edge answers 200 after deploy |
| 5 Root or empty config | nginx hardening | `Config.User` is `101`; envsubst line in logs |
| `server_tokens` layer | nginx hardening | Origin 404 body without `nginx/` |
| 12 HSTS preload | nginx hardening (decision item) | Andrei's decision recorded; header matches it |
| Page defects (colour, viewport, favicon, typo) | Consent-gated defects phase | Andrei's consent recorded per defect; assets ship before references |

## Sources

Direct evidence (2026-11-02, primary):
- Repo files: `index.html`, `Dockerfile`, `deploy/nginx.conf`, `deploy/production/compose.yaml`, `.github/workflows/deploy.yml`; `.planning/codebase/CONCERNS.md`
- Live probes: [geniusgarage.org](https://geniusgarage.org/) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4375); [geniusgarage.org/robots.txt](https://geniusgarage.org/robots.txt) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4376)
- [hstspreload.org preloadable API for geniusgarage.org](https://hstspreload.org/api/v2/preloadable?domain=geniusgarage.org) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4377)
- [nginx docker entrypoint: 20-envsubst-on-templates.sh](https://raw.githubusercontent.com/nginx/docker-nginx/master/entrypoint/20-envsubst-on-templates.sh) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4378)
- [nginx-unprivileged alpine-slim Dockerfile](https://raw.githubusercontent.com/nginx/docker-nginx-unprivileged/main/mainline/alpine-slim/Dockerfile) · [🔖 2026-11-02](https://linkding.lav.ren/bookmarks?details=4379)
- GitHub API: release notes of actions/checkout, docker/setup-buildx-action, docker/login-action, docker/build-push-action; annotations of the last "Build and pin" run; `deploy` branch protection status
- Docker Hub tag API: `nginxinc/nginx-unprivileged`, `cloudflare/cloudflared`

Web search (classified LOW by the confidence seam; MEDIUM where several sources agree):
- [Binding to low ports as a non-root user with Docker](https://nickjanetakis.com/blog/binding-to-low-ports-as-a-non-root-user-with-docker-and-kubernetes); [Docker forum: non-root user able to bind port 80](https://forums.docker.com/t/non-root-user-able-to-bind-to-port-80-why/140524); [AWS re:Post citing moby PR 41030](https://www.repost.aws/questions/QU1bCV9wT4T5iBrrP1c2ISfg/container-cannot-bind-to-port-80-running-as-non-root-user-on-ecs-fargate)
- [Cloudflare default cache behavior](https://developers.cloudflare.com/cache/concepts/default-cache-behavior)
- [GitHub changelog: deprecation of Node 20 on Actions runners](https://github.blog/changelog/2025-09-19-deprecation-of-node-20-on-github-actions-runners/)
- [Workflow syntax: paths-ignore](https://docs.github.com/en/enterprise-server@2.22/actions/learn-github-actions/workflow-syntax-for-github-actions); [actions/runner issue 2324](https://github.com/actions/runner/issues/2324)
- [Dependabot supported ecosystems](https://docs.github.com/en/enterprise-cloud@latest/code-security/dependabot/ecosystems-supported-by-dependabot/supported-ecosystems-and-repositories)
- [Chainguard: imposter commits in GitHub Actions](https://www.chainguard.dev/fr-FR/unchained/what-the-fork-imposter-commits-in-github-actions-and-ci-cd); [Packagist: securing workflows with zizmor](https://blog.packagist.com/securing-our-github-actions-workflows-with-zizmor/)
- cloudflared support window: [cloudflared Go package README](https://pkg.go.dev/github.com/cloudflare/cloudflared@v0.0.0-20260924153110-96d39adbc812) (mirror of the upstream README; confirm in Cloudflare's Tunnel docs)

---
*Pitfalls research for: hardening a static nginx site on Docker Swarm with GitOps pin deploy and no staging*
*Researched: 2026-11-02*
