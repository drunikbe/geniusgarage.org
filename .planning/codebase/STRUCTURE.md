---
last_mapped_commit: 90c66dc8799089babfd08530b68446c7a8eda9f2
last_mapped_at: 2026-11-02
---
# Codebase Structure

**Analysis Date:** 2026-11-02

## Directory Layout

```
geniusgarage.org/              # repository root
├── .github/
│   └── workflows/
│       └── deploy.yml         # CI: build image, pin compose on `deploy` branch
├── deploy/
│   ├── nginx.conf             # nginx server block (template for the image)
│   └── production/
│       └── compose.yaml       # Swarm stack "geniusgarage" for production
├── .planning/                 # GSD planning output (this document lives here)
│   └── codebase/              # Codebase map documents
├── Dockerfile                 # Image: nginx:1-alpine + config + page
├── index.html                 # The only page
└── README.md                  # Deploy, ingress, indexing, rollback, local test
```

Tracked files (from `git ls-files`): `.github/workflows/deploy.yml`, `Dockerfile`, `README.md`, `deploy/nginx.conf`, `deploy/production/compose.yaml`, `index.html`. `.planning/` was added after this analysis.

## Directory Purposes

**`.github/workflows/`:**
- Purpose: GitHub Actions workflows.
- Contains: One workflow, `deploy.yml`.
- Key files: `.github/workflows/deploy.yml`

**`deploy/`:**
- Purpose: Runtime configuration that the image and the stack use.
- Contains: nginx server config and the production compose.
- Key files: `deploy/nginx.conf`, `deploy/production/compose.yaml`

**`deploy/production/`:**
- Purpose: Production stack definition. CI rewrites its `image:` line.
- Contains: `compose.yaml` only.
- Key files: `deploy/production/compose.yaml`
- Note: CI reads `deploy/$ENV_NAME/compose.yaml` with `ENV_NAME=production` (`.github/workflows/deploy.yml`). Another environment would need a new directory of the same name.

**Repository root:**
- Purpose: Image build context and the page.
- Contains: `Dockerfile`, `index.html`, `README.md`.
- Key files: `Dockerfile`, `index.html`

## Key File Locations

**Entry Points:**
- `index.html`: The page served at `/`.
- `Dockerfile`: Image entry (`CMD ["nginx", "-g", "daemon off;"]`).
- `.github/workflows/deploy.yml`: CI entry on push to `main`.

**Configuration:**
- `deploy/nginx.conf`: Headers, gzip, robots.txt, and `try_files`. Copied to the image as a template.
- `deploy/production/compose.yaml`: Replicas, placement (`role == apps`), resources, secret, `ROBOTS_TAG: ''`.
- `Dockerfile`: Base image tag `nginx:1-alpine`, `ROBOTS_TAG` default, healthcheck, stop signal.

**Core Logic:**
- None. The repo has no application code, no scripts, and no source modules.

**Testing:**
- None in the repo. The only check documented is a local smoke test in `README.md` ("Test the image locally"), which runs `docker build`, `docker run` on port 8089, and `curl -sI`.
- CI has no test step (`.github/workflows/deploy.yml`).

**Documentation:**
- `README.md`: Overview, deploy flow, ingress, indexing, rollback, local test.

## Naming Conventions

**Files:**
- Fixed names with no pattern: `Dockerfile`, `README.md`, `index.html`.
- Lowercase, dot-separated config names: `deploy/nginx.conf`, `deploy/production/compose.yaml`.
- Workflow file: `.github/workflows/deploy.yml`.
- Compose uses the `.yaml` extension; the workflow uses `.yml`. Keep both as they are: the paths are referenced by name in `deploy.yml` and in `README.md`.

**Directories:**
- Lowercase, single words: `deploy`, `production`, `workflows`.
- Environment directories are named after the environment: `deploy/<env>/compose.yaml`. Only `production` exists.

**Image and stack names:**
- Image: `ghcr.io/drunikbe/geniusgarage.org`, tag `sha-<full commit SHA>` (`.github/workflows/deploy.yml`).
- Stack: `geniusgarage` (`deploy/production/compose.yaml` header).
- Services: `web`, `cloudflared`.
- Swarm secret: `geniusgarage_cloudflared`.
- Branch: `deploy` (CI-only writer), `main` (source).

## Where to Add New Code

**A change to the page:**
- Edit: `index.html`.
- Tests: None exist. Check locally with the `README.md` smoke test.

**A change to HTTP headers, gzip, or routing:**
- Edit: `deploy/nginx.conf`. Put new headers at server level. Do not add `add_header` inside a `location` (`deploy/nginx.conf` comment).

**A change to the image (base, packages, labels):**
- Edit: `Dockerfile`.

**A change to the production stack (replicas, limits, placement):**
- Edit: `deploy/production/compose.yaml` on `main`. Do not change the `image:` line by hand; the `sha-unpinned` value is intentional.

**A change to the deploy pipeline:**
- Edit: `.github/workflows/deploy.yml`. Keep `concurrency` and the `grep` checks in the `pin` job.

**A second environment (for example staging):**
- Add: `deploy/<env>/compose.yaml` with an `image: ghcr.io/drunikbe/geniusgarage.org:` line. The pin job matches only the `ENV_NAME` set in `deploy.yml`, which is `production`. A new job or a changed `ENV_NAME` is needed. `deploy.yml` says "there is no staging".

**New documentation:**
- Add or edit: `README.md`. Root `*.md` changes do not trigger a build (`paths-ignore: '*.md'` in `.github/workflows/deploy.yml`).

**Static assets (images, CSS, JS):**
- None exist. A new file in the repo root is copied only if the `Dockerfile` `COPY` line names it. Today only `index.html` is copied, so a new asset needs a new `COPY` line.

## Special Directories

**`.github/workflows/`:**
- Purpose: GitHub Actions definitions.
- Generated: No.
- Committed: Yes.

**`deploy/production/`:**
- Purpose: Source of the production stack on `main`.
- Generated: No on `main`. The `deploy` branch copy is generated by CI (`.github/workflows/deploy.yml`).
- Committed: Yes on `main`.

**`deploy` branch (git branch, not a directory):**
- Purpose: Holds `deploy/production/compose.yaml` with the pinned tag. Read by Arcane Git Sync.
- Generated: Yes, by CI only.
- Committed: Yes. CI creates it as an orphan branch on first run.

**`.planning/`:**
- Purpose: GSD planning and codebase maps.
- Generated: Yes, by GSD commands.
- Committed: Yes for planning documents. GSD runtime files are in `.gitignore`.

---

*Structure analysis: 2026-11-02*
