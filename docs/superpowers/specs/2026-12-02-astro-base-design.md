# geniusgarage.org on an Astro base — design

Approved by Andrei on 2026-12-02 (question tool). Task T4 of the vault plan
`meta/design/2026-12-02-unified-privacy-policy-plan.md`.

## Intent

No page loads `cdn.tailwindcss.com`: every third-party request sends the visitor's IP to someone else, and the
privacy notice must name each one (website standard LEG-04). The CSS is built at build time and served from the
site. Andrei suggested an Astro base, like his other static sites.

## Goals

- Same page, same look, same URLs. The served paths of the old and the new image are compared.
- Tailwind built at build time. No outside host in the built HTML or CSS except `umami.lav.ren`.
- Umami through the analytics standard's loader: GPC, Do Not Track and the opt-out are checked before anything loads.
- The deploy keeps its shape: nginx image, the same compose, the same pin job.

## Non-goals

- No new page, no privacy page (phase 3 of the privacy plan proxies `/privacy` from drunik.be).
- No `AGENTS.md` and no `.planning/` (layout alignment is separate work).
- No head changes beyond the CSS and the analytics tag (no viewport meta, no favicon).

## Approaches

| Approach | Trade-off | Chosen |
|---|---|---|
| Astro 7 + Tailwind 4 (`@tailwindcss/vite`) | Same setup as lav.ren and miklav.com. Costs a Node toolchain for one page | **yes** (Andrei) |
| Plain HTML + a hand-written CSS file | No build step. Unlike the other sites; each new page is styled by hand | no |

## Decisions

- **Analytics host** — the standard's same-origin proxy (§4.2) is not possible: Umami runs on huginn, and the
  production swarm has no internal route to it; a hop through Cloudflare replaces the visitor's IP (trap 8). The
  loader is soundog-web's variant: the tracker loads from `data-host` (`https://umami.lav.ren`) with
  `crossorigin="anonymous"`. `umami.lav.ren` is the one allowed outside host. My call, from soundog-web's recorded
  deviation.
- **CSP** — added (Andrei): `script-src 'self' https://umami.lav.ren`, `connect-src 'self' https://umami.lav.ren`,
  `style-src 'self'`. The link's inline `style` attribute moves into Tailwind classes, so no `'unsafe-inline'`.
- **Event name** — `clicked on geniusgarageracing` becomes `click-geniusgarageracing` (Andrei, analytics standard
  decision 23). Umami shows two event names from the deploy date.
- **Build** — a Node build stage in the Dockerfile runs `npm ci`, the build and the tests; the nginx stage copies
  `dist/`. The workflow and the compose do not change. My call: the README's local `docker build .` stays true.
- **PR check** — a new `ci.yml` on pull requests: install, lint, build, test. My call: the repo has no PR check.
- **Toolchain** — handbook node chapter: plain JS, `mise.toml` (Node 26), npm, ESLint + Prettier, vitest, and
  Dependabot for npm, Docker and Actions (ci-and-releases). My call: npm dependencies need it.
- **No preconnect** — PERF-06 asks for a preconnect to a self-hosted Umami. Here it would open a connection to
  `umami.lav.ren` before the loader checks GPC, Do Not Track and the opt-out. My call: leave it out.

## Tests first

- `src/__tests__/site.test.js` reads every built HTML and CSS file and fails on any outside host except
  `umami.lav.ren`. Expected before the change: FAIL (`cdn.tailwindcss.com`).
- The same file checks that every path the old image served (`index.html`) exists in `dist/`.
