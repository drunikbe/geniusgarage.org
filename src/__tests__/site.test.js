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
 * The hosts a built file references. A link (`<a href>`) is followed only on a click, so it is no request.
 * @param {string} file
 */
function hostsIn(file) {
  let text = readFileSync(file, 'utf8');
  if (file.endsWith('.html')) text = text.replace(/<a\b[^>]*>/gi, '');
  return [...text.matchAll(/(?:https?:)?\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)].map((m) =>
    m[1].toLowerCase(),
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
