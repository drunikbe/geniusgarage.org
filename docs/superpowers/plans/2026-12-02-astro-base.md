# geniusgarage.org Astro base Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** serve the one page from an Astro build with Tailwind compiled at build time, so no page loads a third-party
host except our Umami server.

**Architecture:** Astro 7 builds `src/pages/index.astro` into `dist/`. A Node stage in the Dockerfile builds and
tests; the nginx stage serves `dist/` with the existing template config plus a CSP. The tracker loads through the
analytics standard's loader from `https://umami.lav.ren`.

**Tech Stack:** Astro 7, Tailwind 4 (`@tailwindcss/vite`), vitest, ESLint + Prettier, nginx 1-alpine, Node 26.

**Spec:** `docs/superpowers/specs/2026-12-02-astro-base-design.md`

## Global Constraints

- Allowed outside host in built HTML, CSS, JS and in the CSP: `umami.lav.ren` only. A plain `<a href>` is navigation,
  not a request, and is not checked.
- Same look as today, light and dark (`prefers-color-scheme`). Same served paths (`/`, `/index.html`, `/50x.html`,
  `/robots.txt`).
- Click event name: `click-geniusgarageracing`. Website id `a869ad7d-7807-476b-aad9-7a1b31f0d84e`, domain
  `geniusgarage.org`, measurement `legitimate-interest`.
- No inline script and no `style` attribute or `<style>` in the built HTML (the CSP has no `'unsafe-inline'`).
- Deploy shape unchanged: `deploy.yml` and `deploy/production/compose.yaml` stay as they are.
- Plain JavaScript with JSDoc; Node 26 (`mise.toml`); npm with `package-lock.json`.

## Review Focus

1. **A visitor with GPC, DNT or the opt-out still contacts Umami.** Expected: no request to `umami.lav.ren`, so no
   `preconnect` to it either. Test: Task 2 step 1 (no `preconnect`/`dns-prefetch` in the built HTML).
2. **The CSP blocks the page's own CSS or the tracker.** Expected: the CSS loads, `script.js` loads, `/api/send`
   is allowed. Test: Task 3 step 4 (container, browser console without CSP errors).
3. **Astro inlines a small stylesheet as `<style>`.** Expected: a `<link>` to `/_astro/*.css`. Test: Task 2 step 1.
4. **A path the old image served answers 404.** Expected: same file list. Test: Task 3 step 4 (image file diff).
5. **The CSP lists a host the HTML test does not allow.** Expected: CSP hosts ⊆ the allowlist. Test: Task 3 step 1.

---

### Task 1: Toolchain and the failing host check

**Files:**
- Create: `package.json`, `mise.toml`, `.gitignore`, `src/__tests__/site.test.js`

**Interfaces:**
- Produces: `npm test` (vitest) reads `dist/`; `ALLOWED_HOSTS = ['umami.lav.ren']` in the test file.

- [ ] **Step 1: Write the failing test** `src/__tests__/site.test.js`:
  - `no outside host in the built output`: every `.html`, `.css`, `.js` file under `dist/`; strip `<a …>` start tags
    from HTML; collect hosts from `https?://` and protocol-relative `//host` URLs; expect the set ⊆ `ALLOWED_HOSTS`.
  - `every path the old image served exists`: `dist/index.html` exists.
- [ ] **Step 2: Run it against today's site** — `mkdir -p dist && cp index.html dist/ && npm test`.
  Expected: FAIL, hosts include `cdn.tailwindcss.com`.
- [ ] **Step 3: Commit** `test: the built site references no outside host except umami.lav.ren` with the FAIL output.

### Task 2: The Astro page

**Files:**
- Create: `astro.config.mjs`, `src/pages/index.astro`, `src/styles/global.css`, `public/js/analytics-loader.js`
- Delete: `index.html`
- Modify: `src/__tests__/site.test.js`, `package.json`

**Interfaces:**
- Consumes: Task 1's test file.
- Produces: `npm run build` → `dist/index.html`, `dist/_astro/*.css`, `dist/js/analytics-loader.js`.

- [ ] **Step 1: Add failing tests** to `site.test.js`:
  - `the loader is the one analytics tag`: `dist/index.html` has `src="/js/analytics-loader.js"` with
    `data-website-id`, `data-host="https://umami.lav.ren"`, `data-domains="geniusgarage.org"`,
    `data-measurement="legitimate-interest"`; no `script.js` reference; no `rel="preconnect"`/`dns-prefetch`.
  - `nothing inline for the CSP`: no `<script>` without `src`, no `<style`, no ` style=`; a
    `<link rel="stylesheet" href="/_astro/…css">` exists.
  - `the click event`: `data-umami-event="click-geniusgarageracing"`.
- [ ] **Step 2: Build the page.** `astro.config.mjs`: `site: 'https://geniusgarage.org'`,
  `build.inlineStylesheets: 'never'`, `vite.plugins: [tailwindcss()]`. `global.css`: `@import 'tailwindcss';`.
  `index.astro`: today's markup; the typo `jusfify-center` becomes `justify-center`; the link's inline style becomes
  `text-[red] underline`. Loader: soundog-web's `public/js/analytics-loader.js`, header pointing at README
  § Analytics.
- [ ] **Step 3: Run** `rm -rf dist && npm run build && npm test`. Expected: PASS.
- [ ] **Step 4: Screenshots** of the old page (served from `git show main:index.html`) and the new build, light and
  dark, 1280×800. Expected: the same look.
- [ ] **Step 5: Commit** `feat: build the page with Astro and Tailwind 4`.

### Task 3: Image, CSP, CI and lint

**Files:**
- Modify: `Dockerfile`, `deploy/nginx.conf`, `README.md`, `src/__tests__/site.test.js`
- Create: `.dockerignore`, `.github/workflows/ci.yml`, `.github/dependabot.yml`, `eslint.config.mjs`, `.prettierrc`,
  `.prettierignore`, `jsconfig.json`

- [ ] **Step 1: Add a failing test** `the CSP allows no other host`: read `deploy/nginx.conf`, take the
  `Content-Security-Policy` value, collect `https://host` tokens, expect ⊆ `ALLOWED_HOSTS`, and expect
  `script-src 'self' https://umami.lav.ren` and `connect-src 'self' https://umami.lav.ren`.
- [ ] **Step 2: CSP** in `nginx.conf`: `default-src 'self'; script-src 'self' https://umami.lav.ren; connect-src 'self'
  https://umami.lav.ren; style-src 'self'; img-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none';
  form-action 'self'; frame-ancestors 'self'`. Replace the "No Content-Security-Policy" comment.
- [ ] **Step 3: Dockerfile**: `FROM node:26-alpine AS build`, `npm ci`, `npm run build`, `npm test`; the nginx stage
  as today, with `COPY --from=build /app/dist/ /usr/share/nginx/html/`. CI workflow (lav.ren pattern, Node 26):
  `npm ci`, `npm run lint`, `npm run check`, `npm run build`, `npm test`. Lint and format configs from soundog-web.
  README: build, test, § Analytics (the direct-host deviation and why).
- [ ] **Step 4: Verify the container**: `docker build`, run with `ROBOTS_TAG=''`; diff `find /usr/share/nginx/html`
  of the old image (`git stash`-free: build `main` in a second worktree) and the new one; `curl -sI /` shows the CSP;
  the page in a browser shows no console error. Expected: the new list holds every old path.
- [ ] **Step 5: Run** `npm run lint && npm run check && npm test`. Expected: PASS. Commit
  `build: Node build stage, CSP, PR checks`.
