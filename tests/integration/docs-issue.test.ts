import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempDirs } from '../temp-dirs';

const repo = resolve(__dirname, '../..');

// The cases in the first suite are refused before the script makes a request, so none needs a network.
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

// These run the script with fetch replaced by tests/integration/support/fake-github.mjs,
// so they reach the requests and the exit-0 outcomes.
describe('docs-issue script against a fake GitHub', () => {
  const tempDir = tempDirs();
  const stub = join(repo, 'tests/integration/support/fake-github.mjs');

  function runFake(labels: string, ...args: string[]) {
    const log = join(tempDir('artic-docs-issue-'), 'requests.log');
    const result = spawnSync('node', ['--import', stub, 'scripts/docs-issue.mjs', ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH ?? '',
        ISSUE_NUMBER: '417',
        DOCS_REPO: 'wolfware-labs/artic-docs',
        GITHUB_TOKEN: 'test-token',
        FAKE_GITHUB_LABELS: labels,
        FAKE_GITHUB_LOG: log,
      },
    });
    const requests = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : [];
    return { ...result, requests };
  }

  it('sends no POST to the docs repository in a dry run, and says what it would file', () => {
    const result = runFake('', '--dry-run');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Would file "docs: reflect artic#417" for artic#417:');
    expect(result.requests.some((line) => line.startsWith('GET https://api.github.com/repos/wolfware-labs/artic-docs/issues?'))).toBe(true);
    expect(result.requests.filter((line) => line.startsWith('POST') && line.endsWith('/artic-docs/issues'))).toEqual([]);
  });

  it('files the issue with one POST when it is not a dry run', () => {
    const result = runFake('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Filed https://github.com/wolfware-labs/artic-docs/issues/9 for artic#417');
    expect(result.requests.filter((line) => line === 'POST https://api.github.com/repos/wolfware-labs/artic-docs/issues')).toHaveLength(1);
  });

  it.each([
    ['kind/bug', 'a bug needs the docs-workaround label to file'],
    ['type:infra', 'type:infra issues never change what users read'],
    ['kind/infra', 'kind/infra issues never change what users read'],
    ['kind/test', 'kind/test issues never change what users read'],
    ['kind/tracking', 'kind/tracking issues never change what users read'],
  ])('skips %s with one warning and one GET', (label, reason) => {
    const result = runFake(label);
    expect(result.status).toBe(0);
    expect(result.stdout.trimEnd()).toBe(`::warning::artic#417 needs no docs issue: ${reason}`);
    expect(result.requests).toEqual(['GET https://api.github.com/repos/wolfware-labs/artic/issues/417']);
  });
});
