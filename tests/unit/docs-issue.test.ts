import { describe, expect, test } from 'vitest';
import { DOCS_LABEL, docsDecision, docsIssue, findDocsIssue, issueNumber } from '../../scripts/lib/docs-issue.mjs';

describe('issueNumber', () => {
  test.each([
    ['7', 7],
    ['417', 417],
    ['2147483647', 2147483647],
  ])('accepts %j', (text, expected) => {
    expect(issueNumber(text)).toBe(expected);
  });

  test.each([
    [''],
    ['0'],
    ['007'],
    ['+7'],
    ['-1'],
    ['7.0'],
    ['1e3'],
    [' 7'],
    ['7\n'],
    ['7x'],
    ['2147483648'],
    ['Object'],
    ['{"a":1}'],
    ['[7]'],
  ])('rejects %j and names it', (text) => {
    expect(() => issueNumber(text)).toThrow(JSON.stringify(text));
  });

  test.each([[undefined], [null]])('rejects %s', (value) => {
    expect(() => issueNumber(value as unknown as string)).toThrow(/issue number/i);
  });
});

// A REST issue object as GitHub returns it, with only the fields the rule reads.
const issue = (over: Record<string, unknown> = {}, labels: string[] = []) => ({
  number: 417,
  title: 'Document the watch command',
  html_url: 'https://github.com/wolfware-labs/artic/issues/417',
  state: 'closed',
  state_reason: 'completed',
  user: { login: 'author' },
  closed_by: { login: 'maintainer' },
  author_association: 'MEMBER',
  labels: labels.map((name) => ({ name })),
  ...over,
});

describe('docsDecision', () => {
  test.each([
    ['a feature', ['type:feature']],
    ['a docs issue', ['type:docs']],
    ['a design issue', ['type:design']],
    ['a spike', ['type:spike']],
    ['an unlabeled issue', []],
  ])('files %s closed as completed', (_name, labels) => {
    expect(docsDecision(issue({}, labels))).toEqual({ file: true });
  });

  test.each([
    ['a bug', issue({}, ['type:bug']), /bug/],
    ['an infra issue', issue({}, ['type:infra']), /type:infra/],
    ['a test issue', issue({}, ['type:test']), /type:test/],
    ['an infra issue that is also a bug', issue({}, ['type:bug', 'type:infra']), /type:infra/],
    ['an infra issue with docs-workaround', issue({}, ['type:infra', 'docs-workaround']), /type:infra/],
    ['a test issue with docs-workaround', issue({}, ['docs-workaround', 'type:test']), /type:test/],
    ['an open issue', issue({ state: 'open', state_reason: null }, ['type:feature']), /open/],
    ['an open issue with docs-workaround', issue({ state: 'open', state_reason: null }, ['docs-workaround']), /open/],
    ['a not-planned close', issue({ state_reason: 'not_planned' }, ['type:feature']), /completed/],
    ['a duplicate', issue({ state_reason: 'duplicate' }, ['type:feature']), /duplicate/],
    ['a duplicate with docs-workaround', issue({ state_reason: 'duplicate' }, ['docs-workaround']), /duplicate/],
    ['a close with no reason', issue({ state_reason: null }, ['type:feature']), /completed/],
    [
      'an issue its outsider author closed',
      issue({ closed_by: { login: 'author' }, author_association: 'CONTRIBUTOR' }, ['type:feature']),
      /author/,
    ],
    [
      'an issue its author closed, with no association',
      issue({ closed_by: { login: 'author' }, author_association: 'NONE' }, []),
      /author/,
    ],
  ])('skips %s', (_name, input, reason) => {
    const decision = docsDecision(input);
    expect(decision.file).toBe(false);
    expect(decision.reason).toMatch(reason);
  });

  test.each([
    ['a bug with docs-workaround', issue({}, ['type:bug', 'docs-workaround'])],
    ['a not-planned close with docs-workaround', issue({ state_reason: 'not_planned' }, ['docs-workaround'])],
    ['a bug closed as not planned with docs-workaround', issue({ state_reason: 'not_planned' }, ['type:bug', 'docs-workaround'])],
    ['a close with no reason and docs-workaround', issue({ state_reason: null }, ['docs-workaround'])],
    [
      'an issue its outsider author closed, with docs-workaround',
      issue({ closed_by: { login: 'author' }, author_association: 'NONE' }, ['docs-workaround']),
    ],
    ['an issue its member author closed', issue({ closed_by: { login: 'author' }, author_association: 'MEMBER' }, [])],
    ['an issue its owner author closed', issue({ closed_by: { login: 'author' }, author_association: 'OWNER' }, [])],
    ['an issue a collaborator closed themselves', issue({ closed_by: { login: 'author' }, author_association: 'COLLABORATOR' }, [])],
    ['an issue another user closed', issue({ closed_by: { login: 'someone' }, author_association: 'NONE' }, [])],
    ['an issue with no closer on record', issue({ closed_by: null, author_association: 'NONE' }, [])],
  ])('files %s', (_name, input) => {
    expect(docsDecision(input)).toEqual({ file: true });
  });

  test.each([
    ['Type:Bug', 'Docs-Workaround'],
    ['TYPE:BUG', 'DOCS-WORKAROUND'],
  ])('reads labels without regard to case: %s with %s', (type, workaround) => {
    expect(docsDecision(issue({}, [type, workaround]))).toEqual({ file: true });
    expect(docsDecision(issue({}, [type])).file).toBe(false);
    expect(docsDecision(issue({}, ['Type:Infra', workaround])).file).toBe(false);
  });

  test('refuses a pull request', () => {
    expect(() => docsDecision(issue({ pull_request: { url: 'x' } }))).toThrow(/pull request/);
  });

  test.each([
    ['another repository', 'https://github.com/someone/else/issues/417'],
    ['a prefix of the repository name', 'https://github.com/wolfware-labs/artic-docs/issues/417'],
    ['a pull request address', 'https://github.com/wolfware-labs/artic/pull/417'],
  ])('refuses an issue that now lives in %s', (_name, html_url) => {
    expect(() => docsDecision(issue({ html_url }))).toThrow(/wolfware-labs\/artic/);
  });

  test('a skip reason never repeats text the issue author wrote', () => {
    const title = '::error::pwned';
    const decision = docsDecision(issue({ title, state_reason: 'not_planned' }, ['x::error::label']));
    expect(decision.reason).not.toContain('::');
  });
});

describe('docsIssue', () => {
  const pr = 'https://github.com/wolfware-labs/artic/pull/430';
  const built = (over: Record<string, unknown> = {}, closer: string | null = null) =>
    docsIssue(issue(over, ['type:feature', 'release:0.1']), closer);

  test('names the artic issue in the title and carries the docs label', () => {
    const { title, labels } = built();
    expect(title).toBe('docs: reflect artic#417');
    expect(labels).toEqual([DOCS_LABEL]);
    expect(DOCS_LABEL).toBe('docs-sync');
  });

  test('opens the body with the marker line and the issue address', () => {
    const lines = built().body.split('\n');
    expect(lines[0]).toBe('<!-- artic-issue: 417 -->');
    expect(built().body).toContain('https://github.com/wolfware-labs/artic/issues/417');
  });

  test('lists the labels and the closing pull request when there is one', () => {
    expect(built().body).toContain('`type:feature`');
    expect(built().body).toContain('`release:0.1`');
    expect(built().body).not.toContain('/pull/');
    expect(built({}, pr).body).toContain(pr);
  });

  test('puts the title in a code span on one line, with no backtick or control character', () => {
    const body = built({ title: 'Fix `@someone`\tand\r\nmore\u2028x\u0007y' }).body;
    const line = body.split('\n').find((l) => l.includes('Fix'))!;
    expect(line).toMatch(/^[^`]*`[^`]+`$/);
    expect(line).toContain('@someone');
    expect(line).not.toMatch(/[\p{Cc}\p{Zl}\p{Zp}]/u);
    expect(line).toContain('Fix @someone and  more x y');
  });

  test('asks for a docs change or a close with the reason', () => {
    expect(built().body).toMatch(/close this issue/i);
  });
});

describe('findDocsIssue', () => {
  const own = (n: number, title = 'x') => docsIssue(issue({ number: n, title }, []), null);
  const existing = (n: number, over: Record<string, unknown> = {}) => ({
    number: 900 + n,
    state: 'open',
    title: own(n).title,
    body: own(n).body,
    ...over,
  });

  test('finds an issue by its generated title', () => {
    const found = findDocsIssue([{ number: 9, title: 'docs: reflect artic#5', body: 'rewritten' }], 5);
    expect(found?.number).toBe(9);
  });

  test('finds an issue by the marker as a whole body line, whatever its title', () => {
    const found = findDocsIssue([{ number: 9, title: 'Document watch', body: `intro\n${own(5).body}` }], 5);
    expect(found?.number).toBe(9);
  });

  test('reads a marker on a CRLF line', () => {
    const body = own(5).body.replaceAll('\n', '\r\n');
    expect(findDocsIssue([{ number: 9, title: 't', body }], 5)?.number).toBe(9);
  });

  test('counts a closed issue', () => {
    expect(findDocsIssue([{ ...existing(5), state: 'closed' }], 5)?.number).toBe(905);
  });

  test('does not match 12 against 123, in the title or the marker', () => {
    expect(findDocsIssue([existing(123)], 12)).toBeUndefined();
    expect(findDocsIssue([{ number: 1, title: 't', body: '<!-- artic-issue: 123 -->' }], 12)).toBeUndefined();
  });

  test('does not match a marker inside a longer line', () => {
    const body = 'see <!-- artic-issue: 12 --> here';
    expect(findDocsIssue([{ number: 1, title: 't', body }], 12)).toBeUndefined();
  });

  test('a marker written in the artic title does not match another number, and the real one still does', () => {
    const doc = docsIssue(issue({ number: 5, title: '<!-- artic-issue: 12 -->' }, []), null);
    expect(findDocsIssue([{ number: 1, title: doc.title, body: doc.body }], 12)).toBeUndefined();
    expect(findDocsIssue([{ number: 1, title: doc.title, body: doc.body }], 5)?.number).toBe(1);
  });

  test.each([
    ['LF', 'x\n<!-- artic-issue: 12 -->'],
    ['CRLF', 'x\r\n<!-- artic-issue: 12 -->\r\ny'],
    ['a line separator', 'x\u2028<!-- artic-issue: 12 -->\u2028y'],
  ])('a marker after %s in the artic title does not match', (_name, title) => {
    const doc = docsIssue(issue({ number: 5, title }, []), null);
    expect(findDocsIssue([{ number: 1, title: doc.title, body: doc.body }], 12)).toBeUndefined();
    expect(findDocsIssue([{ number: 1, title: doc.title, body: doc.body }], 5)?.number).toBe(1);
  });

  test('copes with an empty body', () => {
    expect(findDocsIssue([{ number: 1, title: 't', body: null }], 5)).toBeUndefined();
  });

  test('finds none in an empty listing', () => {
    expect(findDocsIssue([], 5)).toBeUndefined();
  });
});
