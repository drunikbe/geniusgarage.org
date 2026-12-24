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

const deploy = readFileSync(join(DIR, 'deploy.yml'), 'utf8');

// github.ref_name is "main" for a tag named main too. The full ref names the branch only.
test('only the branch main publishes an image and pins it', () => {
  expect(deploy).not.toContain('github.ref_name ==');
  expect(deploy).toContain("if: github.ref == 'refs/heads/main'");
  expect(deploy).toContain("push: ${{ github.ref == 'refs/heads/main' }}");
});

// A tag can be pushed again with another image behind it. A digest names one image.
test('the pin names the digest that the build job pushed', () => {
  expect(deploy).toContain('digest: ${{ steps.build.outputs.digest }}');
  expect(deploy).toContain('DIGEST: ${{ needs.build.outputs.digest }}');
  expect(deploy).toContain('sha-${SHA}@${DIGEST}');
});

// A re-run of an old run would otherwise move production back to its commit.
test('a commit that is not the tip of main is not pinned', () => {
  expect(deploy).toContain('git ls-remote origin refs/heads/main');
});

// In `publish && exit 0` bash ignores -e inside publish(), so a failed step needs its own return.
test('each file step of publish() stops on failure', () => {
  const body = deploy.match(/publish\(\) \{[\s\S]*?\n {10}\}/)?.[0] ?? '';
  const steps = body.split('\n').filter((l) => /^\s+(mkdir|cp|git add) /.test(l));
  expect(steps).toHaveLength(3);
  expect(steps.filter((l) => !l.endsWith('|| return 1'))).toEqual([]);
});
