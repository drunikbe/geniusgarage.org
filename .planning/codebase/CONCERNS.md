---
last_mapped_commit: 90c66dc8799089babfd08530b68446c7a8eda9f2
last_mapped_at: 2026-11-02
---
<!-- refreshed: 2026-11-02 -->
# Codebase Concerns

**Analysis Date:** 2026-11-02

## Scope

The repository holds one static page and its deploy path. Tracked files:

- `index.html` (27 lines)
- `Dockerfile` (34 lines)
- `deploy/nginx.conf` (47 lines)
- `deploy/production/compose.yaml` (90 lines)
- `.github/workflows/deploy.yml` (131 lines)
- `README.md` (60 lines)

No application code, test files, test configuration, or lint configuration exists. No `.dockerignore` is tracked. `.gitignore` holds only the GSD runtime rules.

## Tech Debt

**Third-party script loaded from a CDN with no pinning:**
- Issue: `index.html` loads Tailwind from `https://cdn.tailwindcss.com` as a render-blocking script in `<head>`. Tailwind classes are compiled in the browser at run time. No build step exists.
- Files: `index.html`, `deploy/nginx.conf` (comment on lines 17-18 acknowledges the dependency)
- Impact: The page depends on a third-party host for styling. The script has no `integrity` attribute. Until the script loads, the page renders unstyled. A CDN outage or altered script changes the page for every visitor.
- Conflict: Andrei's standard requires every library, font, and asset to load from a local copy, never a CDN. This page does not meet that standard.
- Fix approach: Vendor a compiled Tailwind stylesheet into the repo, or replace the classes with a small local stylesheet. Serve it from `/usr/share/nginx/html/` through the existing `COPY` in `Dockerfile`.

**Third-party analytics loaded from a CDN-style host with no pinning:**
- Issue: `index.html` loads `https://umami.lav.ren/script.js` with a `data-website-id` attribute. No `integrity` attribute is set.
- Files: `index.html`
- Impact: Analytics depends on a host outside this stack. If the host fails, analytics data stops. The page still renders. Any change to the served script runs on the production page.
- Fix approach: Serve the Umami script from a local copy in the image, or add an `integrity` hash and keep the host under review.

**Floating base image tag:**
- Issue: `Dockerfile` line 8 uses `FROM nginx:1-alpine`. The tag floats to the latest 1.x alpine build.
- Files: `Dockerfile`
- Impact: Two builds of the same commit can produce different images. A rebuild can pull a changed nginx version without a repo change.
- Fix approach: Pin the base image to a digest, for example `nginx:1-alpine@sha256:<digest>`, and update the digest in a reviewed change.

**Floating sidecar image tag:**
- Issue: `deploy/production/compose.yaml` line 53 uses `cloudflare/cloudflared:latest` for the tunnel connector.
- Files: `deploy/production/compose.yaml`
- Impact: The rollback path in `README.md` reverts only the `web` image pin. Each new `cloudflared` task pulls whatever `latest` resolves to at that time. A `git revert` does not restore an earlier `cloudflared` version.
- Fix approach: Pin `cloudflared` to a specific version tag or digest in `deploy/production/compose.yaml`. Record the version in the same pin flow that CI uses for `web`.

**Unpinned third-party GitHub Actions:**
- Issue: `.github/workflows/deploy.yml` uses version tags, not commit SHAs: `actions/checkout@v4`, `docker/setup-buildx-action@v3`, `docker/login-action@v3`, `docker/build-push-action@v6`.
- Files: `.github/workflows/deploy.yml`
- Impact: A retagged or compromised action release runs in the job that holds `packages: write` and `contents: write`.
- Fix approach: Pin each action to a full commit SHA with the version as a comment.

**No `.dockerignore`:**
- Issue: `Dockerfile` builds with `context: .` in CI (`deploy.yml`). No `.dockerignore` file exists.
- Files: `Dockerfile`, `.github/workflows/deploy.yml`
- Impact: The whole working tree, including `.git`, is sent to the builder. The final image only copies `index.html` and `deploy/nginx.conf`, so this affects build time and cache use, not image contents.
- Fix approach: Add a `.dockerignore` that excludes `.git`, `.github`, `.planning`, and `*.md`.

**Image name must be lowercase:**
- Issue: CI builds the tag from `${{ github.repository }}` (`deploy.yml` lines for `tags:` and `IMAGE:`). GHCR requires lowercase names.
- Files: `.github/workflows/deploy.yml`, `deploy/production/compose.yaml`
- Impact: The current repository path is lowercase, so the build works. Renaming the repo owner to a name with capitals breaks the push and the pin pattern together.
- Fix approach: Hard-code the lowercase image name, or lowercase it in a workflow step.

## Known Bugs

**Misspelled Tailwind class in `<body>`:**
- Symptoms: The body class list contains `jusfify-center` (`index.html`, line 11). That is not a Tailwind class, so `justify-center` is not applied.
- Files: `index.html`
- Trigger: Always. The content block centers only because its child uses `mx-auto`.
- Workaround: Correct the spelling to `justify-center`, or remove the flex justify class if the layout is kept as is.

**Inline style overrides the Tailwind color class on the link:**
- Symptoms: The link has `class="text-red-400"` and `style="color: red; ..."`. The inline style wins, so the `text-red-400` class has no visible effect.
- Files: `index.html`
- Trigger: Always.
- Workaround: Remove one of the two color declarations so the intent is explicit.

**Favicon request returns 404:**
- Symptoms: No `<link rel="icon">` exists in `index.html`. Browsers request `/favicon.ico`. `deploy/nginx.conf` returns 404 for it through `try_files`.
- Files: `index.html`, `deploy/nginx.conf`
- Trigger: Any browser visit that requests a favicon.
- Workaround: Add a `<link rel="icon">` tag, or add an icon file to the image.

## Security Considerations

**No Content-Security-Policy:**
- Risk: Any injected script runs on the production origin. The page loads scripts from two external hosts, so an allow-list policy is needed.
- Files: `deploy/nginx.conf` (comment at lines 17-18 states the omission)
- Current mitigation: `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and HSTS are set in `deploy/nginx.conf`.
- Recommendations: Remove the CDN dependency first (see Tech Debt). Then add a CSP that allows only `'self'` and the Umami host.

**Unencrypted hop from the tunnel to nginx:**
- Risk: `cloudflared` sends traffic to `http://web:80` over the stack's overlay network. The `internal` network in `deploy/production/compose.yaml` (lines 11-13) sets `driver: overlay` with no `driver_opts: encrypted: "true"`. Swarm does not encrypt overlay traffic by default.
- Files: `deploy/production/compose.yaml`, `README.md` (Ingress section)
- Current mitigation: TLS ends at Cloudflare. The overlay network is internal to the swarm, and no port is published.
- Recommendations: Enable overlay encryption for the `internal` network if the swarm nodes share a network that is not fully trusted.

**HSTS with `preload` is a long commitment:**
- Risk: `deploy/nginx.conf` sends `max-age=31536000; includeSubDomains; preload`. Browsers that honour it will refuse HTTP for a year. Removing `preload` later requires a manual removal request.
- Files: `deploy/nginx.conf`
- Current mitigation: The header is sent only over HTTPS through Cloudflare. The origin listens on port 80 only, so browsers see the header only on HTTPS responses.
- Recommendations: Confirm that every public hostname serves HTTPS before preload is submitted. Keep `includeSubDomains` in mind for any other subdomain of `geniusgarage.org`.

**Container runs without a `USER` directive:**
- Risk: `Dockerfile` does not set `USER`. The `nginx:1-alpine` master process runs as root by default.
- Files: `Dockerfile`
- Current mitigation: The container holds one static file and no writable application data.
- Recommendations: Use the unprivileged nginx image variant or a `USER` directive that suits the base image's layout.

**nginx version is exposed:**
- Risk: `deploy/nginx.conf` does not set `server_tokens off`. The `Server` response header shows the nginx version.
- Files: `deploy/nginx.conf`
- Current mitigation: None.
- Recommendations: Add `server_tokens off;` in the `server` block.

**Third-party GitHub Action permissions in CI:**
- Risk: The `pin` job in `deploy.yml` holds `contents: write`. Any compromised step in that job can push to the `deploy` branch, which Arcane Git Sync applies to production.
- Files: `.github/workflows/deploy.yml`
- Current mitigation: Only the `main` branch triggers the `pin` job (`if: github.ref_name == 'main'`). The `deploy` branch is written only by that job, per `README.md`.
- Recommendations: Pin actions to SHAs (see Tech Debt). Protect the `deploy` branch against direct pushes except from the CI identity. The repo does not show whether branch protection is set. This cannot be verified from the repository.

## Performance Bottlenecks

**Render-blocking runtime CSS compiler:**
- Problem: The Tailwind script in `<head>` (`index.html`, line 7) blocks rendering and compiles CSS in the browser on every page load.
- Files: `index.html`
- Cause: Play CDN usage with no build step.
- Improvement path: Ship a prebuilt stylesheet. Remove the script tag.

**No Brotli compression:**
- Problem: `deploy/nginx.conf` sets gzip only (`gzip on`, `gzip_min_length 1024`). The comment on line 7 states that Brotli is skipped.
- Files: `deploy/nginx.conf`
- Cause: No Brotli module is built into the image.
- Improvement path: Gzip covers the single small page. No action is needed at current size.

## Fragile Areas

**robots and indexing switch depends on one env var:**
- Files: `Dockerfile` (line 25, `ENV ROBOTS_TAG="noindex, nofollow"`), `deploy/nginx.conf` (lines 19-20 and 33-41), `deploy/production/compose.yaml` (line 31, `ROBOTS_TAG: ''`)
- Why fragile: The production indexable state comes from an empty value in the compose file. Any other stack that omits the variable is noindex. Any edit that sets `ROBOTS_TAG` to a non-empty value on production removes the public page from search. An empty `add_header` value is silently not sent, so a mistake here does not produce a visible error.
- Safe modification: Change `ROBOTS_TAG` only in `deploy/production/compose.yaml`. Check the result with the local test in `README.md` (`curl -sI` must show no `X-Robots-Tag`).
- Test coverage: No automated check exists for the header or for `robots.txt`.

**Deploy path has no pre-deploy validation:**
- Files: `.github/workflows/deploy.yml`, `deploy/nginx.conf`, `index.html`
- Why fragile: CI builds and pins the image without running `nginx -t`, an HTML check, or a container start test. A broken `deploy/nginx.conf` or `index.html` is pinned and sent to production. Swarm's `update_config.failure_action: rollback` in `deploy/production/compose.yaml` only catches failures that the `HEALTHCHECK` reports.
- Safe modification: Run `docker build` and a container health check in the `build` job before the push. Run `nginx -t` inside the built image.
- Test coverage: No tests, no linters, and no config checks exist in the repository.

**Sed-based pin depends on a single line pattern:**
- Files: `.github/workflows/deploy.yml` (pin job, "Render the pinned compose file" step)
- Why fragile: The pin uses `sed -E "s#^([[:space:]]*image: ${IMAGE}:).*#\1sha-${SHA}#"`. The `IMAGE` value contains unescaped dots, which the regex treats as any character. A second `image:` line for the same name would also be rewritten. The `grep` guards catch a missing line, not an extra one.
- Safe modification: Keep one `image:` line for `ghcr.io/drunikbe/geniusgarage.org` in `deploy/production/compose.yaml`. Keep the `sha-unpinned` placeholder line unique.
- Test coverage: None.

**Deploy branch is written by CI and read by Git Sync:**
- Files: `.github/workflows/deploy.yml` (pin job, "Commit the pin to the deploy branch" step), `README.md` (How it deploys section)
- Why fragile: Editing `deploy/production/compose.yaml` on `deploy` by hand is overwritten by the next pin. The rollback in `README.md` is a manual `git revert` pushed to `deploy`, which is a second writer. The `publish` retry loop refetches the branch with `--depth=1`. It does not rebase.
- Safe modification: Make rollback changes only as `git revert` on `deploy`, as `README.md` states. Do not edit `deploy/production/compose.yaml` by hand on `deploy`.
- Test coverage: None.

**Failure mode when the GHCR package goes private:**
- Files: `README.md` (GHCR package visibility section), `deploy/production/compose.yaml`
- Why fragile: The swarm pulls the image without credentials. A visibility change makes every new task fail to pull. Running tasks continue, but scale-up and restart fail.
- Safe modification: Keep the package public, as `README.md` states. Check visibility after any change to the GitHub or GHCR settings.
- Test coverage: None.

## Scaling Limits

**Single production environment with automatic deploy:**
- Current capacity: Two `web` replicas at 0.50 CPU and 128M each. Two `cloudflared` replicas at 0.25 CPU and 128M each, on nodes labelled `role == apps` (`deploy/production/compose.yaml`).
- Limit: No staging environment exists (`README.md` states "there is no staging"). Every green build on `main` reaches production through the `deploy` branch.
- Scaling path: Add a staging stack that follows a separate branch, or add a manual approval step before the `pin` job.

**Image retention is not documented:**
- Current capacity: Each `main` build pushes a `sha-<commit>` tag to GHCR (`deploy.yml`, build job).
- Limit: The rollback in `README.md` needs the earlier tag to exist in GHCR. The repo has no retention or cleanup rule.
- Scaling path: Document the GHCR retention policy, or keep a list of tags that rollback depends on.

## Dependencies at Risk

**Tailwind Play CDN:**
- Risk: `cdn.tailwindcss.com` serves a runtime compiler intended for development. It is not a versioned production asset in this repo.
- Impact: The page layout depends on a script that the repo does not version or verify.
- Migration plan: Vendor a compiled stylesheet, as described under Tech Debt.

**Floating image tags:**
- Risk: `nginx:1-alpine` (`Dockerfile`) and `cloudflare/cloudflared:latest` (`deploy/production/compose.yaml`) change without a repo change.
- Impact: Rebuilds and task restarts can run different software versions.
- Migration plan: Pin both to digests or versions, as described under Tech Debt.

## Missing Critical Features

**Mobile viewport is not declared:**
- Problem: `index.html` has no `<meta name="viewport">` tag. Mobile browsers render the page at desktop width.
- Blocks: Responsive layout of the page on phones. The page has no responsive classes to rely on, so the effect is limited to the default scale.

**No page description or social metadata:**
- Problem: `index.html` has no `<meta name="description">` and no Open Graph tags.
- Blocks: Search and link-preview text for the page.

## Test Coverage Gaps

**No tests exist:**
- What's not tested: The HTML page, the `deploy/nginx.conf` headers and `robots.txt` behaviour, the `ROBOTS_TAG` switch, the `Dockerfile` build, and the compose stack.
- Files: `index.html`, `deploy/nginx.conf`, `Dockerfile`, `deploy/production/compose.yaml`
- Risk: A change to the robots switch or the security headers reaches production unnoticed. The local check in `README.md` is manual.
- Priority: High for the robots and header checks. Low for the static page itself.

**No config validation in CI:**
- What's not tested: `nginx -t` on `deploy/nginx.conf`, `docker compose config` or `docker stack config` on `deploy/production/compose.yaml`, and workflow lint.
- Files: `.github/workflows/deploy.yml`
- Risk: A syntax error in a config file is pinned and deployed.
- Priority: Medium.

---

*Concerns audit: 2026-11-02*
