# Requirements: geniusgarage.org

**Defined:** 2026-11-02
**Core Value:** A visitor at geniusgarage.org always gets the page and its link to Genius Garage Racing, and every change reaches production through the pinned, reversible deploy path.

## v1 Requirements

Requirements for this milestone (hardening). Each maps to roadmap phases. There is no staging: every
merge to `main` deploys, so each requirement must hold on the merge that delivers it.

### Checks before deploy (CI)

- [ ] **CI-01**: A maintainer's push to `main` tests the built image before it is pushed and pinned: the container starts with the rendered server block (`nginx -t` through the entrypoint, `nginx -T` shows the block), `/` answers 200 and contains the Genius Garage Racing link
- [ ] **CI-02**: The image test checks the robots switch in both states: `ROBOTS_TAG` unset gives `X-Robots-Tag: noindex, nofollow` and a `Disallow: /` robots.txt; `ROBOTS_TAG` empty gives no `X-Robots-Tag` and a 404 for `/robots.txt`
- [ ] **CI-03**: A pull request runs the same image test and the lint, without registry login, push or pin
- [ ] **CI-04**: CI lints `deploy/production/compose.yaml` against the Swarm schema and the workflow with actionlint; the `pin` job runs only after lint and build pass
- [ ] **CI-05**: A change that touches only Markdown, `.planning/**` or `.gitignore` does not build or pin; a change under `deploy/` still builds and pins
- [ ] **CI-06**: A maintainer runs the same image test locally with one command; the README smoke test points to it

### Pinned supply chain (PIN)

- [ ] **PIN-01**: Each GitHub Action in the workflow is pinned to a full commit SHA, with its version as a comment
- [ ] **PIN-02**: `cloudflared` is pinned to a version and index digest, starting at the version that runs in production today
- [ ] **PIN-03**: The base image is pinned to an index digest

### Image hardening (IMG)

- [ ] **IMG-01**: nginx runs as an unprivileged user (uid 101) and still listens on port 80, so the tunnel target `http://web:80` does not change; CI asserts both
- [ ] **IMG-02**: No response reveals the nginx version (`server_tokens off`); CI asserts it
- [ ] **IMG-03**: The image build context holds only the files the image needs (`.dockerignore` allowlist)

### Local assets and CSP (PAGE)

- [ ] **PAGE-01**: A visitor's browser loads the page styling from `/styles.css` in the image and makes no request to `cdn.tailwindcss.com`; the page looks the same as today in light and dark mode
- [ ] **PAGE-02**: Every response carries a Content-Security-Policy that allows only `'self'` and the Umami host, shipped first as Report-Only and then enforced; Umami still records page views and the link event

### Page defects, with Andrei's consent (FIX)

- [ ] **FIX-01**: The body centers its content with `justify-center` (the class typo `jusfify-center` is fixed)
- [ ] **FIX-02**: The link color has one declaration (today the inline `color: red` overrides `text-red-400`)
- [ ] **FIX-03**: The page declares a mobile viewport
- [ ] **FIX-04**: A request for `/favicon.ico` no longer answers 404

## v2 Requirements

Deferred. Tracked but not in the current roadmap.

### Maintenance

- **MAINT-01**: Dependabot opens update PRs for the GitHub Actions, the base image and `cloudflared` pins (no auto-merge)
- **MAINT-02**: A recorded decision on the HSTS `preload` token (keep or remove)
- **MAINT-03**: A `zizmor` audit of the workflow
- **MAINT-04**: The container runs with a read-only root filesystem

### Page

- **PAGEX-01**: The Umami tracker loads from a local copy
- **PAGEX-02**: The page has a description and social link-preview metadata
- **PAGEX-03**: A designed favicon replaces the minimal fix

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Redesign, new content, new pages | No issue asks for it; the page is kept as the legacy box served it |
| A build pipeline for the page (Node, Tailwind in CI) | The stylesheet is generated once and committed; no build stage in the image |
| Tailwind v4 | Its preflight and palette differ from the v3.4.17 the CDN serves; the page would change |
| Staging environment | The workflow says "there is no staging"; a push to `main` is production |
| Moving nginx to port 8080 | The tunnel target `http://web:80` lives in the Cloudflare dashboard, outside the repo |
| Changes to live systems (Swarm, Arcane, Cloudflare, DNS, GHCR settings) | Operated outside this repo; Andrei checks them by hand |
| Moving away from Swarm, Cloudflare Tunnel or GHCR | The deploy path is new (2026-10-25) and works |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| CI-01 | Phase 1 | Pending |
| CI-02 | Phase 1 | Pending |
| CI-03 | Phase 1 | Pending |
| CI-04 | Phase 2 | Pending |
| CI-05 | Phase 1 | Pending |
| CI-06 | Phase 1 | Pending |
| PIN-01 | Phase 2 | Pending |
| PIN-02 | Phase 2 | Pending |
| PIN-03 | Phase 3 | Pending |
| IMG-01 | Phase 3 | Pending |
| IMG-02 | Phase 3 | Pending |
| IMG-03 | Phase 3 | Pending |
| PAGE-01 | Phase 4 | Pending |
| PAGE-02 | Phase 4 | Pending |
| FIX-01 | Phase 5 | Pending |
| FIX-02 | Phase 5 | Pending |
| FIX-03 | Phase 5 | Pending |
| FIX-04 | Phase 5 | Pending |

**Coverage:**
- v1 requirements: 18 total
- Mapped to phases: 18
- Unmapped: 0 ✓

---
*Requirements defined: 2026-11-02*
*Last updated: 2026-11-02 after roadmap creation*
