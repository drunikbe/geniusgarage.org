---
last_mapped_commit: 90c66dc8799089babfd08530b68446c7a8eda9f2
last_mapped_at: 2026-11-02
---
# Testing Patterns

**Analysis Date:** 2026-11-02

## Test Framework

**Runner:**
- Not detected. No test framework, test runner, or test config file exists in this repo.
- Tracked files: `index.html`, `Dockerfile`, `deploy/nginx.conf`, `deploy/production/compose.yaml`, `.github/workflows/deploy.yml`, `README.md`.
- No `package.json`, `*_test.*`, `*.spec.*`, `tests/` directory, or `jest`/`vitest`/`pytest`/`bats` config.

**Assertion Library:**
- Not applicable.

**Run Commands:**
```bash
# Local smoke test of the image (documented in README.md, "Test the image locally")
docker build -t geniusgarage:local .
docker run -d --rm -p 8089:80 -e ROBOTS_TAG='' --name gg geniusgarage:local
curl -sI localhost:8089/        # expect 200, no X-Robots-Tag
docker rm -f gg
```

No other run commands are defined.

## Test File Organization

**Location:**
- No test files exist.

**Naming:**
- Not applicable.

## Test Structure

Not applicable. No automated test suite exists.

## Verification That Does Exist

The repo verifies changes with checks inside the build and deploy pipeline, not with a test suite.

**Image build:**
- `Dockerfile` defines a `HEALTHCHECK` that runs `wget -qO- http://localhost/` every 30 seconds, with 3 retries. It is the only automated runtime check. Source: `Dockerfile` lines 31-32.
- The build runs `docker build` with `push: true` in `.github/workflows/deploy.yml`. The build fails if the image does not build. No test step runs.

**Pin step (CI):**
- `deploy.yml` `pin` job checks its own sed edit before it commits:
  - `grep -qE "^[[:space:]]*image: ${IMAGE}:"` confirms the source compose file has an image line to rewrite (lines 89-92).
  - `grep -qF "image: ${IMAGE}:sha-${SHA}"` confirms the rendered file names the new tag (lines 94-97).
- These checks guard the deploy path. They do not test the page or the nginx behavior.

**Rollout gate (Swarm):**
- `deploy/production/compose.yaml` sets `update_config.order: start-first` and `failure_action: rollback`. The image `HEALTHCHECK` gates the rollout. Source: `deploy/production/compose.yaml` lines 40-55.
- `monitor: 30s` is set on `update_config`. Swarm watches each new task for 30 seconds before it counts the update as complete.

**Not present:**
- No `nginx -t` syntax check in the build or deploy workflow.
- No HTML validation or link check.
- No `hadolint`, `actionlint`, `yamllint`, or `docker compose config` step.
- No test for the robots behavior (`ROBOTS_TAG` set vs empty) in CI. The behavior is documented in `README.md` ("Indexing") and `deploy/nginx.conf`.

## Manual Checks Documented

`README.md` lists these checks for an operator:

**Local image check:**
- Run with `-e ROBOTS_TAG=''` to match production. Expect `200` and no `X-Robots-Tag` header.
- Run without the variable to match the image default. Expect `X-Robots-Tag: noindex, nofollow`, and `/robots.txt` returns `Disallow: /`. The README gives only the production case. The default case follows from `deploy/nginx.conf` lines 26 and 36-40.

**Deploy check:**
- `README.md` does not define a post-deploy check. Rollback steps are in "Rollback".

## Mocking

Not applicable. No code units or external services are mocked. `index.html` calls two external services at load time: the Umami script (`https://umami.lav.ren/script.js`) and the Tailwind CDN script (`https://cdn.tailwindcss.com`). No test stubs them.

## Fixtures and Factories

Not applicable. No test data exists.

## Coverage

**Requirements:** None enforced. No coverage tool is configured.

**View Coverage:** Not applicable.

## Test Types

**Unit Tests:** Not used.

**Integration Tests:** Not used. The local `docker run` plus `curl` in `README.md` is the closest manual integration check.

**E2E Tests:** Not used.

**Accessibility or visual checks:** Not configured.

## Common Patterns

Not applicable. When automated tests are added, start with the local `docker run` + `curl` header check from `README.md`. Those checks need no new framework.

## Adding Tests Later

Guidance for future work, based on what is already in the repo:
- Add image-level checks to `.github/workflows/deploy.yml` in the `build` job, after `Build and push image`, or as a step that runs the image built with `load: true`. The current build pushes without loading the image locally.
- The robots and security headers are set in `deploy/nginx.conf`. A check that runs `curl -sI` against both `ROBOTS_TAG=''` and the default would cover those headers.
- `deploy/production/compose.yaml` has no validator in CI. `docker compose -f deploy/production/compose.yaml config` would check its syntax, but `${IMAGE}:sha-unpinned` is intentional and does not exist, so validate the rendered copy from the `pin` job.

---

*Testing analysis: 2026-11-02*
