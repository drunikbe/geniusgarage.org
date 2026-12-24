// @ts-check
// The build and deploy chain: what the workflows may run and publish.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const DIR = '.github/workflows';
const workflows = readdirSync(DIR).map((f) => readFileSync(join(DIR, f), 'utf8'));

// A tag can be moved to other code. A commit SHA cannot. Dependabot keeps the SHA and the version comment current.
test('every action is referenced by a full commit SHA', () => {
  const refs = workflows.flatMap((w) => [...w.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]));
  expect(refs.length).toBeGreaterThan(0);
  expect(refs.filter((r) => !/@[0-9a-f]{40}$/.test(r))).toEqual([]);
});

// Only the pin job pushes. Each other checkout leaves no token in .git/config for later steps to read.
test('only the checkout of the pin job keeps its credentials', () => {
  const checkouts = workflows
    .join('\n')
    .split(/uses:\s*actions\/checkout@/)
    .slice(1);
  const keeps = checkouts.filter(
    (c) => !/^\S+[^\n]*\n\s+with:\n\s+persist-credentials: false/.test(c),
  );
  expect(checkouts).toHaveLength(3);
  expect(keeps).toHaveLength(1);
});
