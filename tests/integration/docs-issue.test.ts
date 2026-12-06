import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repo = resolve(__dirname, '../..');

// Every case here is refused before the script makes a request, so none needs a network.
function run(env: Record<string, string>, ...args: string[]) {
  return spawnSync('node', ['scripts/docs-issue.mjs', ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', ...env },
  });
}

describe('docs-issue script', () => {
  it.each([
    ['an empty issue number', { ISSUE_NUMBER: '', DOCS_REPO: 'wolfware-labs/artic-docs' }, 'Invalid issue number: ""'],
    ['no issue number', { DOCS_REPO: 'wolfware-labs/artic-docs' }, 'Invalid issue number: undefined'],
    ['a number with a suffix', { ISSUE_NUMBER: '7x', DOCS_REPO: 'wolfware-labs/artic-docs' }, 'Invalid issue number: "7x"'],
    ['a number with a newline', { ISSUE_NUMBER: '7\n', DOCS_REPO: 'wolfware-labs/artic-docs' }, 'Invalid issue number: "7\\n"'],
    ['a bad docs repository', { ISSUE_NUMBER: '7', DOCS_REPO: 'not a repo' }, 'Invalid docs repository: "not a repo"'],
    ['no docs repository', { ISSUE_NUMBER: '7' }, 'Invalid docs repository'],
  ])('exits 1 with the reason for %s', (_name, env, message) => {
    const result = run(env);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stdout).toBe('');
  });

  it('refuses the same input in a dry run', () => {
    const result = run({ ISSUE_NUMBER: '7x', DOCS_REPO: 'wolfware-labs/artic-docs' }, '--dry-run');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Invalid issue number');
  });
});
