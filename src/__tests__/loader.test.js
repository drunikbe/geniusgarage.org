// @ts-check
// The analytics loader decides before any analytics code loads (analytics standard r2.3, decisions 4 and 7).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { expect, test } from 'vitest';

const code = readFileSync('public/js/analytics-loader.js', 'utf8');

/**
 * Runs the loader in a bare context and returns the scripts it added to <head>.
 * @param {{ gpc?: boolean, dnt?: string, windowDnt?: string, store?: Record<string, string> | 'blocked', measurement?: string, integrity?: string }} [browser]
 */
function run({
  gpc,
  dnt,
  windowDnt,
  store = {},
  measurement = 'legitimate-interest',
  integrity,
} = {}) {
  /** @type {{ src?: string, crossOrigin?: string, integrity?: string, attributes: Record<string, string> }[]} */
  const added = [];
  vm.runInNewContext(code, {
    document: {
      currentScript: {
        dataset: {
          websiteId: 'site-1',
          host: 'https://umami.example',
          domains: 'geniusgarage.org',
          measurement,
          ...(integrity ? { integrity } : {}),
        },
      },
      createElement: () => ({
        attributes: /** @type {Record<string, string>} */ ({}),
        /** @param {string} k @param {string} v */
        setAttribute(k, v) {
          this.attributes[k] = v;
        },
      }),
      head: { appendChild: (/** @type {any} */ el) => added.push(el) },
    },
    navigator: { globalPrivacyControl: gpc, doNotTrack: dnt },
    window: { doNotTrack: windowDnt },
    localStorage: {
      getItem: (/** @type {string} */ k) => {
        if (store === 'blocked') throw new Error('storage is blocked');
        return store[k] ?? null;
      },
    },
  });
  return added;
}

test.each([
  ['Global Privacy Control', { gpc: true }],
  ['Do Not Track in navigator', { dnt: '1' }],
  ['Do Not Track in window', { windowDnt: '1' }],
  ['the opt-out', { store: { 'umami.disabled': '1' } }],
  ['consent mode without consent', { measurement: 'consent' }],
])('loads nothing with %s', (_, browser) => {
  expect(run(browser)).toEqual([]);
});

test('loads the tracker once, from the given host, with no credentials', () => {
  const added = run();
  expect(added).toHaveLength(1);
  expect(added[0].src).toBe('https://umami.example/script.js');
  expect(added[0].crossOrigin).toBe('anonymous');
  expect(added[0].attributes).toEqual({
    'data-website-id': 'site-1',
    'data-domains': 'geniusgarage.org',
    'data-performance': 'true',
    'data-do-not-track': 'true',
  });
});

test('loads the tracker in consent mode once the visitor allowed measurement', () => {
  expect(run({ measurement: 'consent', store: { 'analytics.measure': '1' } })).toHaveLength(1);
});

test('a browser that blocks storage still gets the tracker: no opt-out can be stored there', () => {
  expect(run({ store: 'blocked' })).toHaveLength(1);
});

// Subresource Integrity: the browser then runs the tracker only when it is the reviewed file.
test('gives the tracker the integrity value from data-integrity', () => {
  expect(run({ integrity: 'sha384-reviewed' })[0].integrity).toBe('sha384-reviewed');
  expect(run()[0].integrity).toBeUndefined();
});
