// @ts-check
// The production stack file: what Swarm pulls and runs.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const compose = readFileSync('deploy/production/compose.yaml', 'utf8');

// A floating tag such as latest runs whatever the registry holds at deploy time, next to the tunnel token.
// The web image is pinned by CI on the deploy branch, so only the other images are checked here.
test('every outside image is pinned by version and digest', () => {
  const images = [...compose.matchAll(/^\s*image:\s*(\S+)/gm)].map((m) => m[1]);
  const outside = images.filter((i) => !i.startsWith('ghcr.io/drunikbe/geniusgarage.org:'));
  expect(outside.length).toBeGreaterThan(0);
  expect(outside.filter((i) => !/^[^:@]+:\d[\w.-]*@sha256:[0-9a-f]{64}$/.test(i))).toEqual([]);
});

// A pin without updates grows old: Dependabot must read the stack file too.
test('Dependabot reads the stack file', () => {
  const dependabot = readFileSync('.github/dependabot.yml', 'utf8');
  expect(dependabot).toMatch(
    /package-ecosystem: docker-compose\n\s+directory: \/deploy\/production\n/,
  );
});
