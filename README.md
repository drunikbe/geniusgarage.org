# geniusgarage.org

One static page that points visitors to Genius Garage Racing. Astro builds
`src/pages/index.astro` into `dist/`, with Tailwind 4 compiled at build time.
It is served by `nginx:1-alpine` from the image
`ghcr.io/drunikbe/geniusgarage.org`, on the production Docker Swarm.

## Develop

Node 26 (`mise.toml`), npm.

```sh
npm ci
npm run dev                         # http://localhost:4321
npm run lint && npm run check       # ESLint + Prettier, type check
npm run build && npm test           # the tests read dist/
```

`.github/workflows/ci.yml` runs these on every pull request to `main`.

## How it deploys

- A push to `main` runs `.github/workflows/deploy.yml`: it builds the image
  (a Node stage builds the site and runs the tests; a failure stops the
  image), pushes it as `:sha-<commit>`, and commits `deploy/production/compose.yaml`
  with that tag to the `deploy` branch. CI is the only writer of `deploy`.
- Arcane Git Sync applies `deploy/production/compose.yaml` from the `deploy`
  branch as the swarm stack `geniusgarage` (services `web` and `cloudflared`,
  two replicas each, on nodes with `role == apps`).
- The `main` copy of the compose names `:sha-unpinned`, a tag that does not
  exist: it is never deployed as it is.
- Changes go to `main` by pull request.

**GHCR package visibility:** the package `geniusgarage.org` is public, so the
swarm pulls the image without credentials. Keep it public: a private package
makes every pull fail.

## Ingress

- The stack has its own Cloudflare Tunnel, `geniusgarage.org (production)`.
  `cloudflared` dials out; no port is published.
- The tunnel token is the external Swarm secret `geniusgarage_cloudflared`,
  created once on a manager. No secret is in this repo.
- The public hostnames `geniusgarage.org` and `www.geniusgarage.org` point to
  `http://web:80` in the Zero Trust dashboard. A Cloudflare Redirect Rule sends
  `www` to the apex.

## Indexing

The image fails closed: it sends `X-Robots-Tag: noindex, nofollow` and a
`Disallow: /` robots.txt unless `ROBOTS_TAG` is empty. The production compose
sets `ROBOTS_TAG: ''`, so production is indexable.

## Analytics

Umami, under the analytics standard (vault
`knowledge/web-programming/analytics-standard.md`), measurement mode
`legitimate-interest`. The page loads one tag, `/js/analytics-loader.js`. The
loader checks Global Privacy Control, Do Not Track and the opt-out first, and
loads nothing when one is set.

One deviation from the standard: the tracker loads from `https://umami.lav.ren`,
not from a same-origin proxy. Umami runs on huginn, and this stack has no
internal route to it. A proxy through Cloudflare would replace each visitor's IP
with the server's (the standard's trap 8). So `umami.lav.ren` is the one outside
host: `src/__tests__/site.test.js` fails on any other host in the built site or
in the CSP (`deploy/nginx.conf`). There is no `preconnect` to it, because a
preconnect reaches Umami before the loader's checks.

## Rollback

Revert the pin commit on the `deploy` branch and push:

```sh
git fetch origin deploy
git switch deploy
git revert <pin-commit>
git push origin deploy
```

Git Sync then applies the previous tag. Never run `docker stack deploy` by
hand.

## Test the image locally

```sh
docker build -t geniusgarage:local .
docker run -d --rm -p 8089:80 -e ROBOTS_TAG='' --name gg geniusgarage:local
curl -sI localhost:8089/        # 200, no X-Robots-Tag
docker rm -f gg
```
