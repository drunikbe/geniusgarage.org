# Roadmap: geniusgarage.org

## Overview

This milestone hardens the delivery path and the image of the geniusgarage.org page. It adds no
product feature. CI first gets an image test that runs before every push and pin. Lint and pinned
versions follow, then an unprivileged nginx on a digest-pinned base. The page then loads its styling
from the image, and a Content-Security-Policy limits the page to its own origin and the Umami host.
The page defects come last, each one only with Andrei's consent.

**Rules for every phase:**
- Every merge to `main` deploys to production. There is no staging. Each merge must leave
  geniusgarage.org serving the page and its link to Genius Garage Racing.
- An asset ships in one merge, and the first reference to it ships in a later merge. During the
  rolling update, an old task must never get a request for a new file.
- A check on a live system that only Andrei can do is a prerequisite of the phase that needs it, not
  a work item. The dependent change does not merge before the check is recorded, unless the
  prerequisite says it does not block.
- This file is the only roadmap of the repo. keijiban publishes it.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: CI safety net** - Test the exact built image before every push and pin, and on every pull request
- [ ] **Phase 2: Lint and pinned CI** - Lint the workflow and the compose file; pin every Action and `cloudflared`
- [ ] **Phase 3: Image hardening** - Unprivileged nginx on a digest-pinned base, no version in responses, minimal build context
- [ ] **Phase 4: Local stylesheet and CSP** - Styling from the image instead of the CDN, then a CSP for `'self'` and Umami only
- [ ] **Phase 5: Page defects (consent-gated)** - Fix each page defect that Andrei approves, and nothing else

## Phase Details

### Phase 1: CI safety net
**Goal**: No image reaches the `deploy` branch unless CI tested that exact image first, and every pull request shows the same test result before merge
**Mode:** mvp
**Depends on**: Nothing (first phase)
**Requirements**: CI-01, CI-02, CI-03, CI-05, CI-06
**Prerequisites** (Andrei, live systems): none
**Success Criteria** (what must be TRUE):
  1. A push to `main` builds the image, tests that exact image, and only then pushes it and pins it on `deploy`. When the test fails, `deploy` does not change and production keeps the last pin.
  2. The image test checks that the container starts through its entrypoint with the rendered server block (`nginx -t` passes and `nginx -T` shows the block), and that `/` answers 200 with the Genius Garage Racing link. The test passes on today's image.
  3. The image test checks the robots switch in both states: `ROBOTS_TAG` unset gives `X-Robots-Tag: noindex, nofollow` and a `Disallow: /` robots.txt; `ROBOTS_TAG` empty gives no `X-Robots-Tag` and a 404 for `/robots.txt`.
  4. A pull request runs the same image test without registry login, push or pin. A change to only Markdown, `.planning/**` or `.gitignore` does not build or pin; a change under `deploy/` still builds and pins.
  5. A maintainer runs the same image test locally with one command, and the README smoke test points to that command.
**Plans**: TBD
**UI hint**: no

### Phase 2: Lint and pinned CI
**Goal**: A broken workflow or compose file fails CI before the pin, and every GitHub Action and `cloudflared` runs at a pinned, known version
**Mode:** mvp
**Depends on**: Phase 1
**Requirements**: CI-04, PIN-01, PIN-02
**Prerequisites** (Andrei, live systems):
- Before the first merge of this phase: branch protection on `main` requires the image-test check from Phase 1. After the `lint` check reports for the first time, it becomes a required check too. A check that a path filter can skip is never marked as required, or a pull request that the filter skips can never merge.
- Before the `cloudflared` pin merges: a read-only look at the Swarm tasks of stack `geniusgarage` gives the `cloudflared` version that runs today.
**Success Criteria** (what must be TRUE):
  1. A push or pull request with a `deploy/production/compose.yaml` that fails the Swarm schema, or a workflow that actionlint rejects, fails the `lint` job, and the `pin` job does not run.
  2. A pull request shows the `lint` result beside the image-test result before merge.
  3. Each GitHub Action in the workflow references a full 40-character commit SHA with its version as a comment. The first push to `main` after this change still writes a pin commit on `deploy`.
  4. The production compose file names `cloudflared` by version and index digest, starting at the version that runs today. This pin lands in its own merge, and geniusgarage.org still answers through the tunnel after the rollout.
**Plans**: TBD
**UI hint**: no

### Phase 3: Image hardening
**Goal**: The image runs nginx as an unprivileged user on a digest-pinned base, shows no nginx version, and holds only the files it needs, while the tunnel target `http://web:80` stays the same
**Mode:** mvp
**Depends on**: Phase 1
**Requirements**: IMG-01, IMG-02, IMG-03, PIN-03
**Prerequisites** (Andrei, live systems):
- Before the base-image change merges: a read-only check shows that the production Docker Engine is 20.10 or later and does not override `net.ipv4.ip_unprivileged_port_start`. If this is not true, nginx as uid 101 cannot open port 80 and every new task fails.
- HSTS `preload` token, keep or remove (MAINT-02, v2): this does not block. The phase does not change the HSTS header.
**Success Criteria** (what must be TRUE):
  1. nginx in the image runs as uid 101 and listens on port 80. The CI image test asserts both, and geniusgarage.org still answers through the tunnel after the rollout.
  2. No response shows the nginx version: the `Server` header and the error pages carry no version string, and the CI image test asserts it.
  3. The Dockerfile names its base image by index digest. The base change and the digest pin land in the same merge.
  4. The build context holds only the files the image needs: `.dockerignore` is an allowlist, and a repo-only file such as `README.md` or a file under `.planning/` does not reach the image.
**Plans**: TBD
**UI hint**: no

### Phase 4: Local stylesheet and CSP
**Goal**: The page loads only from its own origin and the Umami host, every response carries a Content-Security-Policy that enforces this, and the page looks the same as today
**Mode:** mvp
**Depends on**: Phase 3
**Requirements**: PAGE-01, PAGE-02
**Prerequisites** (Andrei, live systems):
- Before each CSP merge (Report-Only and enforced): the Cloudflare zone features that inject scripts stay off (Rocket Loader, Web Analytics auto-injection, Zaraz). The CSP would block them.
**Success Criteria** (what must be TRUE):
  1. A visitor's browser loads the styling from `/styles.css` and makes no request to `cdn.tailwindcss.com`. Screenshots before and after show the same page in light and dark mode.
  2. The CI image test asserts that `/styles.css` answers 200 with `text/css`. The file ships in one merge, and `index.html` references it in a later merge, so no visitor gets an unstyled page during the rolling update.
  3. Every response carries a Content-Security-Policy whose only sources are `'self'` and `https://umami.lav.ren`. The one exception is `style-src-attr 'unsafe-inline'` for the inline style on the link, which stays until Phase 5 removes that style. The CI image test asserts the header.
  4. The policy ships first as `Content-Security-Policy-Report-Only`. A later merge enforces it after the browser console shows no violation.
  5. With the enforced policy, Umami still records a page view and the "clicked on geniusgarageracing" event.
**Plans**: TBD
**UI hint**: yes

### Phase 5: Page defects (consent-gated)
**Goal**: Each page defect that Andrei approves is fixed, and nothing else on the page changes
**Mode:** mvp
**Depends on**: Phase 4
**Requirements**: FIX-01, FIX-02, FIX-03, FIX-04
**Consent gate**: Andrei's consent, recorded per defect, before the plan for that defect executes. A defect without consent stays as the legacy page has it. An unattended run does not ask; it stops at this gate.
**Success Criteria** (what must be TRUE):
  1. The body centers its content with `justify-center`; the typo `jusfify-center` is gone, and `styles.css` holds the class.
  2. The link color has one declaration: the inline `color: red` is gone. If no inline style attribute remains, the CSP drops `style-src-attr 'unsafe-inline'`.
  3. The page declares a mobile viewport and renders at device width on a phone.
  4. A request for `/favicon.ico` no longer answers 404, and the CI image test asserts it.
**Plans**: TBD
**UI hint**: yes

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5. Phase 3 depends only on Phase 1, so it can run in parallel with Phase 2.

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. CI safety net | 0/0 | Not started | - |
| 2. Lint and pinned CI | 0/0 | Not started | - |
| 3. Image hardening | 0/0 | Not started | - |
| 4. Local stylesheet and CSP | 0/0 | Not started | - |
| 5. Page defects (consent-gated) | 0/0 | Not started | - |
