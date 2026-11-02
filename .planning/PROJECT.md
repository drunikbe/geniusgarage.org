# geniusgarage.org

## What This Is

A one-page static website for the domain geniusgarage.org, owned by DRUNIK, and its image-based
deployment workflow. The page is the `index.html` that the legacy Hetzner box served, kept as it
was: it tells visitors that they are probably looking for "Genius Garage Racing by Casey Putsch" and
links to https://geniusgarageracing.com/. Since 2026-10-25 it serves from the production Docker
Swarm as stack `geniusgarage`, behind its own Cloudflare Tunnel.

## Core Value

A visitor at geniusgarage.org always gets the page and its link to Genius Garage Racing, and every
change reaches production through the pinned, reversible deploy path.

## Requirements

### Validated

- ✓ The page `index.html` serves at `/` from `nginx:1-alpine` in the image
  `ghcr.io/drunikbe/geniusgarage.org` — existing
- ✓ A push to `main` builds a `linux/amd64` image `:sha-<commit>` and CI pins it on the `deploy`
  branch; root `*.md` changes do not build — existing
- ✓ Arcane Git Sync applies the `deploy` branch copy of `deploy/production/compose.yaml` as stack
  `geniusgarage` (`web` ×2, `cloudflared` ×2, `role == apps`) — existing
- ✓ Ingress through the stack's own Cloudflare Tunnel; the token is the external Swarm secret
  `geniusgarage_cloudflared`; `www` redirects to the apex at the Cloudflare edge — existing
- ✓ The image fails closed for indexing (`X-Robots-Tag: noindex, nofollow` and a `Disallow: /`
  robots.txt) unless `ROBOTS_TAG` is empty; production sets it empty — existing
- ✓ Security headers at server level: `X-Frame-Options`, `X-Content-Type-Options`,
  `Referrer-Policy`, `Permissions-Policy`, HSTS — existing
- ✓ Rollback is a `git revert` of a pin commit on `deploy` — existing
- ✓ Umami analytics records page views and the "clicked on geniusgarageracing" event — existing

### Active

- [ ] The page loads its styling from a local file in the image, not from `cdn.tailwindcss.com`
- [ ] The server sends a Content-Security-Policy that allows `'self'` and the Umami host only
- [ ] The base image (`nginx:1-alpine`) is pinned to a digest, `cloudflared` to a version, and the
      four GitHub Actions to commit SHAs
- [ ] CI checks the built image before the pin: `nginx -t`, the container starts, `/` answers 200,
      and the robots switch behaves in both states
- [ ] CI lints the production compose file and the workflow
- [ ] A planning-only change (`.planning/**`, `.gitignore`) does not rebuild or re-pin the image
- [ ] The server hides its version (`server_tokens off`), the build context excludes repo-only files
      (`.dockerignore`), and nginx runs unprivileged
- [ ] Page defects are fixed once Andrei consents: the `jusfify-center` class typo, the inline
      `color: red` that overrides `text-red-400`, the missing viewport meta tag, and the 404 for
      `/favicon.ico`

### Out of Scope

- A redesign, new content, new pages or a build pipeline for the page — no issue asks for it, and
  the page is kept as the legacy box served it
- A staging environment — the workflow says "there is no staging"; a push to `main` is production
- Changes to live systems outside the repo (Swarm, Arcane Git Sync, the Cloudflare tunnel, hostnames,
  redirect rules including the zone's "redirect to nona" rule, DNS, GHCR package settings) — they are
  operated outside this repo
- A move away from Docker Swarm, Cloudflare Tunnel or GHCR — the deploy path is new (2026-10-25)
  and works
- Cockpit state (milestones, due dates) in this repo — the life-cockpit vault tracks it under
  `#drunik`

## Context

- The repo `drunikbe/geniusgarage.org` is public. It holds six tracked files: `index.html`,
  `Dockerfile`, `deploy/nginx.conf`, `deploy/production/compose.yaml`,
  `.github/workflows/deploy.yml`, `README.md`. See `.planning/codebase/` for the full map.
- On 2026-11-02 the repo has no open issues, no milestones and no open pull requests. PR #1
  ("docs: the GHCR package is already public") merged on 2026-10-24. The last pin is
  `production → sha-c19b66f1bc84`. The last CI runs are green.
- No tests and no linters exist. The README documents a manual smoke test (`docker build`,
  `docker run -p 8089:80 -e ROBOTS_TAG=''`, `curl -sI localhost:8089/`). GitHub CodeQL default
  setup runs on pushes and pull requests.
- The page loads the Tailwind Play CDN (a runtime compiler for development, unpinned, no SRI) and the
  Umami script from `umami.lav.ren`. `deploy/nginx.conf` omits a CSP because of these two hosts.
- `paths-ignore: '*.md'` matches root Markdown only. Changes under `.planning/` start a build and a
  pin of an identical page.
- Known concerns, ranked, are in `.planning/codebase/CONCERNS.md`.

## Constraints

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

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Serve the page from an nginx image on the production swarm, pinned by CI on a `deploy` branch (2026-10-25) | The tag in git is the deploy; rollback is a `git revert` | ✓ Good |
| No staging environment | One static page; a push to `main` is production | — Pending |
| Robots switch fails closed in the image | Any stack that is not production stays out of search | ✓ Good |
| Own Cloudflare Tunnel per stack; token as an external Swarm secret | No published port, no secret in the repo | ✓ Good |
| GHCR package stays public | The swarm pulls without credentials | ✓ Good |
| This repo owns its roadmap: `.planning/ROADMAP.md` is the one roadmap file (keijiban standard, 2026-11-01) | keijiban publishes it to projects.static.lav.ren; the vault keeps the enrollment only | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-11-02 after initialization*
