// @ts-check
// Checks against the built site in dist/: run `npm run build` first.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const DIST = 'dist';
/** Our Umami server, where the analytics loader fetches the tracker (README § Analytics). */
const ALLOWED_HOSTS = ['umami.lav.ren'];

/** @returns {string[]} every built HTML, CSS and JS file */
function builtFiles() {
  return readdirSync(DIST, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.(html|css|js)$/.test(f))
    .map((f) => join(DIST, f));
}

/**
 * The hosts a built file references. A link's `href` is followed only on a click, and a comment (Tailwind's license
 * banner) loads nothing, so neither is a request. The rest of an `<a>` tag (a `ping`, say) is still checked.
 * @param {string} file
 */
function hostsIn(file) {
  let text = readFileSync(file, 'utf8');
  if (file.endsWith('.html')) {
    text = text.replace(/<!--[\s\S]*?-->/g, '').replace(/(<a\b[^>]*?)\shref="[^"]*"/gi, '$1');
  }
  if (file.endsWith('.css')) text = text.replace(/\/\*[\s\S]*?\*\//g, '');
  // The whole authority after //, without user info and port, so user@host and odd hosts are caught too.
  return [...text.matchAll(/\/\/([^\s/"'<>]+)/g)].map(
    (m) => m[1].toLowerCase().split('@').pop()?.split(':')[0] ?? '',
  );
}

// Website standard LEG-04: every outside host sends the visitor's IP to someone else.
test('no outside host in the built output, except our Umami server', () => {
  const hosts = new Set(builtFiles().flatMap(hostsIn));
  expect([...hosts].filter((h) => !ALLOWED_HOSTS.includes(h))).toEqual([]);
});

// The old image served index.html; nginx adds /robots.txt and the base image /50x.html.
test('every page the old image served is built', () => {
  expect(existsSync(join(DIST, 'index.html'))).toBe(true);
});

const page = () => readFileSync(join(DIST, 'index.html'), 'utf8');

// Analytics standard § 4: the loader is the one entry point, so GPC, Do Not Track and the opt-out are checked
// before anything reaches Umami. A preconnect would reach it first.
test('the loader is the one analytics tag', () => {
  const html = page();
  const loader = html.match(/<script\b[^>]*src="\/js\/analytics-loader\.js"[^>]*>/)?.[0] ?? '';
  expect(loader).toContain('data-website-id="a869ad7d-7807-476b-aad9-7a1b31f0d84e"');
  expect(loader).toContain('data-host="https://umami.lav.ren"');
  expect(loader).toContain('data-domains="geniusgarage.org"');
  expect(loader).toContain('data-measurement="legitimate-interest"');
  expect(html).not.toContain('script.js');
  expect(html).not.toMatch(/rel="(preconnect|dns-prefetch)"/);
  // Anywhere else (a preload, a direct tag), Umami would be reached before the loader's checks.
  const mentions = builtFiles().flatMap(
    (f) => readFileSync(f, 'utf8').match(/umami\.lav\.ren/g) ?? [],
  );
  expect(mentions).toHaveLength(1);
  expect(existsSync(join(DIST, 'js', 'analytics-loader.js'))).toBe(true);
});

// The CSP (deploy/nginx.conf) has no 'unsafe-inline'.
test('nothing inline that the CSP would block', () => {
  const html = page();
  expect(html.match(/<script\b(?![^>]*\bsrc=)[^>]*>/g) ?? []).toEqual([]);
  expect(html).not.toMatch(/<style\b|\sstyle=/);
  const css = html.match(/<link rel="stylesheet" href="(\/_astro\/[^"]+\.css)"/)?.[1];
  expect(css).toBeDefined();
  expect(existsSync(join(DIST, String(css)))).toBe(true);
});

// global.css scans only src/pages: a class outside it would build to no CSS. #334155 is Tailwind 3's slate-700.
test('the stylesheet holds the page classes and the pinned colour', () => {
  const css = builtFiles()
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(f, 'utf8'))
    .join('');
  expect(css).toContain('.justify-center');
  expect(css).toContain('#334155');
});

// Analytics standard decision 23: kebab-case event names.
test('the outbound link reports its click', () => {
  expect(page()).toContain('data-umami-event="click-geniusgarageracing"');
});

// The browser's own guard: the CSP names no host the built site may not use.
test('the CSP allows no other outside host', () => {
  const conf = readFileSync('deploy/nginx.conf', 'utf8');
  const csp = conf.match(/add_header Content-Security-Policy "([^"]+)"/)?.[1] ?? '';
  expect(csp).toContain("script-src 'self' https://umami.lav.ren;");
  expect(csp).toContain("connect-src 'self' https://umami.lav.ren;");
  expect(csp).toContain("style-src 'self';");
  // Every source is 'self', 'none' or an allowed host: a bare host, a wildcard or a scheme such as https: would let
  // other hosts in, and 'unsafe-inline' would let inline code run.
  const sources = csp.split(';').flatMap((d) => d.trim().split(/\s+/).slice(1));
  const outside = sources.filter(
    (s) => !["'self'", "'none'"].includes(s) && !ALLOWED_HOSTS.some((h) => s === `https://${h}`),
  );
  expect(outside).toEqual([]);
});

// Astro's HTML compression drops the line break between text and a following link.
test('a space stays between the text and the link', () => {
  expect(page()).toMatch(/looking for\s+<a\b/);
});

// Cloudflare ends TLS, so nginx sees plain HTTP: an absolute redirect would name http:// and the request's Host.
test('nginx hides its version and redirects with a path only', () => {
  const conf = readFileSync('deploy/nginx.conf', 'utf8');
  expect(conf).toMatch(/^\s*server_tokens off;$/m);
  expect(conf).toMatch(/^\s*absolute_redirect off;$/m);
});
