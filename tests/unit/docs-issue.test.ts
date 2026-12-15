import { describe, expect, test, vi } from 'vitest';
import {
  DOCS_LABEL,
  docsDecision,
  docsIssue,
  findDocsIssue,
  githubApi,
  issueNumber,
  oneLine,
  outcomeLines,
  syncDocsIssue,
} from '../../scripts/lib/docs-issue.mjs';
import { articIssue as issue } from '../github-issue.mjs';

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

describe('docsDecision', () => {
  test.each([
    ['a feature', ['type:feature']],
    ['a docs issue', ['type:docs']],
    ['a design issue', ['type:design']],
    ['a spike', ['type:spike']],
    ['kind/feature', ['kind/feature']],
    ['kind/docs', ['kind/docs']],
    ['kind/decision', ['kind/decision']],
    ['kind/spike', ['kind/spike']],
    ['a feature with area and stage labels', ['kind/feature', 'area/core', 'release/mvp']],
    ['kind:bug, the old separator on a new name', ['kind:bug']],
    ['kind/bugs, a plural', ['kind/bugs']],
    ['kind/infrastructure, a listed name as its prefix', ['kind/infrastructure']],
    ['kind:infra, the old separator on a listed name', ['kind:infra']],
    ['kind/tracker, a near spelling of kind/tracking', ['kind/tracker']],
    ['area/debugger, a label that only contains bug', ['area/debugger']],
    ['an unlabeled issue', []],
  ])('files %s closed as completed', (_name, labels) => {
    expect(docsDecision(issue({}, labels))).toEqual({ file: true });
  });

  test.each([
    ['a bug', issue({}, ['type:bug']), /bug/],
    ['kind/bug', issue({}, ['kind/bug']), /bug/],
    ['type:bug with kind/bug', issue({}, ['type:bug', 'kind/bug']), /bug/],
    ['kind/infra with type:infra, reported in list order', issue({}, ['kind/infra', 'type:infra']), /type:infra/],
    ['kind/bug with kind/infra', issue({}, ['kind/bug', 'kind/infra']), /kind\/infra/],
    ['an infra issue', issue({}, ['type:infra']), /type:infra/],
    ['a test issue', issue({}, ['type:test']), /type:test/],
    ['an infra issue that is also a bug', issue({}, ['type:bug', 'type:infra']), /type:infra/],
    ['an infra issue with docs-workaround', issue({}, ['type:infra', 'docs-workaround']), /type:infra/],
    ['a test issue with docs-workaround', issue({}, ['docs-workaround', 'type:test']), /type:test/],
    ['kind/infra', issue({}, ['kind/infra']), /kind\/infra/],
    ['kind/test', issue({}, ['kind/test']), /kind\/test/],
    ['kind/tracking', issue({}, ['kind/tracking']), /kind\/tracking/],
    ['kind/infra with docs-workaround', issue({}, ['kind/infra', 'docs-workaround']), /kind\/infra/],
    ['kind/test with docs-workaround', issue({}, ['kind/test', 'docs-workaround']), /kind\/test/],
    ['kind/tracking with docs-workaround', issue({}, ['kind/tracking', 'docs-workaround']), /kind\/tracking/],
    ['a stage tracker', issue({}, ['kind/tracking', 'release/mvp']), /kind\/tracking/],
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
    ['kind/bug with docs-workaround', issue({}, ['kind/bug', 'docs-workaround'])],
    ['type:bug with kind/bug and docs-workaround', issue({}, ['type:bug', 'kind/bug', 'docs-workaround'])],
    ['kind/bug closed as not planned with docs-workaround', issue({ state_reason: 'not_planned' }, ['kind/bug', 'docs-workaround'])],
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
    ['Kind/Bug', 'Docs-Workaround'],
    ['KIND/BUG', 'DOCS-WORKAROUND'],
    ['Type:Bug', 'Docs-Workaround'],
    ['TYPE:BUG', 'DOCS-WORKAROUND'],
  ])('reads labels without regard to case: %s with %s', (type, workaround) => {
    expect(docsDecision(issue({}, [type, workaround]))).toEqual({ file: true });
    expect(docsDecision(issue({}, [type])).file).toBe(false);
    expect(docsDecision(issue({}, ['Type:Infra', workaround])).file).toBe(false);
  });

  test.each(['Kind/Tracking', 'KIND/INFRA'])('always skips %s regardless of case', (kind) => {
    expect(docsDecision(issue({}, [kind])).file).toBe(false);
    expect(docsDecision(issue({}, [kind, 'Docs-Workaround'])).file).toBe(false);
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

describe('oneLine', () => {
  test.each([
    ['a line feed', 'a\nb'],
    ['a carriage return', 'a\rb'],
    ['a tab', 'a\tb'],
    ['a bell', 'a\u0007b'],
    ['a line separator', 'a\u2028b'],
    ['a paragraph separator', 'a\u2029b'],
  ])('turns %s into a space', (_name, text) => {
    expect(oneLine(text)).toBe('a b');
  });

  test('leaves other text alone', () => {
    expect(oneLine('::warning:: `x` @y')).toBe('::warning:: `x` @y');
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

  test('skips a pull request that carries the title or the marker, and still finds the real issue', () => {
    const pr = existing(5, { number: 1, pull_request: { url: 'https://example.test/pr/1' } });
    expect(findDocsIssue([pr], 5)).toBeUndefined();
    expect(findDocsIssue([pr, existing(5)], 5)?.number).toBe(905);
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

// A fake fetch: each call takes the next reply and is recorded.
type Reply = { status?: number; body?: unknown; link?: string };
function fakeFetch(replies: Reply[] | ((url: string) => Reply)) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const reply = typeof replies === 'function' ? replies(url) : replies[calls.length - 1];
    if (!reply) throw new Error(`unexpected request ${calls.length}: ${url}`);
    return new Response(JSON.stringify(reply.body ?? {}), {
      status: reply.status ?? 200,
      headers: reply.link ? { Link: reply.link } : {},
    });
  };
  return { calls, fetch: fetch as unknown as typeof globalThis.fetch };
}

describe('githubApi', () => {
  const docsRepo = 'wolfware-labs/artic-docs';
  const api = (replies: Reply[] | ((url: string) => Reply), token: string | null = 'secret-token') => {
    const fake = fakeFetch(replies);
    return { ...fake, api: githubApi({ fetch: fake.fetch, token: token ?? undefined, docsRepo }) };
  };
  const next = (url: string) => `<${url}>; rel="next", <${url}>; rel="last"`;
  const page = (n: number) => `https://api.github.com/repositories/1/issues?labels=docs-sync&state=all&per_page=100&page=${n}`;

  test.each(['a/b/c', 'a b/c', 'nodash', '', 'a/b?x', '../x/y'])('refuses the docs repository %j before any request', (bad) => {
    const fake = fakeFetch([]);
    expect(() => githubApi({ fetch: fake.fetch, token: 't', docsRepo: bad })).toThrow(/repository/i);
    expect(fake.calls).toEqual([]);
  });

  describe('issue', () => {
    test('reads the artic issue by number', async () => {
      const { api: a, calls } = api([{ body: { number: 417 } }]);
      await expect(a.issue(417)).resolves.toEqual({ number: 417 });
      expect(calls[0].url).toBe('https://api.github.com/repos/wolfware-labs/artic/issues/417');
    });

    test.each([404, 403, 500, 301])('throws on a %s answer', async (status) => {
      const { api: a } = api([{ status, body: {} }]);
      await expect(a.issue(417)).rejects.toThrow(String(status));
    });
  });

  describe('closer', () => {
    const nodes = (...n: unknown[]) => ({ data: { repository: { issue: { timelineItems: { nodes: n } } } } });

    test('returns the address of the closing pull request', async () => {
      const { api: a, calls } = api([{ body: nodes({ closer: { url: 'https://github.com/wolfware-labs/artic/pull/430' } }) }]);
      await expect(a.closer(417)).resolves.toBe('https://github.com/wolfware-labs/artic/pull/430');
      expect(calls[0].url).toBe('https://api.github.com/graphql');
      expect(calls[0].init.method).toBe('POST');
      const sent = JSON.parse(String(calls[0].init.body));
      expect(sent.variables).toEqual({ owner: 'wolfware-labs', name: 'artic', number: 417 });
      expect(sent.query).toContain('CLOSED_EVENT');
    });

    test.each([
      ['a commit', nodes({ closer: {} })],
      ['no closer', nodes({ closer: null })],
      ['no close event', nodes()],
    ])('returns null for %s', async (_name, body) => {
      const { api: a } = api([{ body }]);
      await expect(a.closer(417)).resolves.toBeNull();
    });

    test.each([
      ['a non-2xx status', { status: 502, body: {} }],
      ['an errors array', { body: { errors: [{ message: 'nope' }], data: null } }],
      ['no data', { body: {} }],
      ['no issue', { body: { data: { repository: { issue: null } } } }],
    ])('throws on %s', async (_name, reply) => {
      const { api: a } = api([reply]);
      await expect(a.closer(417)).rejects.toThrow();
    });
  });

  describe('docsIssues', () => {
    test('reads the labeled issues, open and closed', async () => {
      const { api: a, calls } = api([{ body: [{ number: 1 }] }]);
      await expect(a.docsIssues()).resolves.toEqual([{ number: 1 }]);
      expect(calls[0].url).toBe('https://api.github.com/repos/wolfware-labs/artic-docs/issues?labels=docs-sync&state=all&per_page=100');
    });

    test('follows rel="next" across pages', async () => {
      const { api: a, calls } = api([
        { body: [{ number: 1 }], link: next(page(2)) },
        { body: [{ number: 2 }] },
      ]);
      await expect(a.docsIssues()).resolves.toEqual([{ number: 1 }, { number: 2 }]);
      expect(calls.map((c) => c.url)).toEqual([
        'https://api.github.com/repos/wolfware-labs/artic-docs/issues?labels=docs-sync&state=all&per_page=100',
        page(2),
      ]);
    });

    test('follows only rel="next" through a middle page that also links prev, last and first', async () => {
      const first = 'https://api.github.com/repos/wolfware-labs/artic-docs/issues?labels=docs-sync&state=all&per_page=100';
      const middle = `<${first}>; rel="prev", <${page(3)}>; rel="next", <${page(3)}>; rel="last", <${first}>; rel="first"`;
      const { api: a, calls } = api([
        { body: [{ number: 1 }], link: next(page(2)) },
        { body: [{ number: 2 }], link: middle },
        { body: [{ number: 3 }] },
      ]);
      await expect(a.docsIssues()).resolves.toEqual([{ number: 1 }, { number: 2 }, { number: 3 }]);
      expect(calls.map((c) => c.url)).toEqual([first, page(2), page(3)]);
    });

    test('throws instead of reading a 51st page', async () => {
      const { api: a, calls } = api(() => ({ body: [], link: next(page(2)) }));
      await expect(a.docsIssues()).rejects.toThrow(/50 pages/);
      expect(calls).toHaveLength(50);
    });

    test('throws on a page that is not an array', async () => {
      const { api: a } = api([{ body: { message: 'x' } }]);
      await expect(a.docsIssues()).rejects.toThrow(/array/);
    });

    test('throws on a non-2xx status', async () => {
      const { api: a } = api([{ status: 500 }]);
      await expect(a.docsIssues()).rejects.toThrow('500');
    });

    test('never follows a next link to another host, so the token stays on GitHub', async () => {
      const { api: a, calls } = api([{ body: [], link: next('https://evil.example/issues?page=2') }]);
      await expect(a.docsIssues()).rejects.toThrow(/api\.github\.com/);
      expect(calls).toHaveLength(1);
    });
  });

  describe('create', () => {
    const doc = { title: 'docs: reflect artic#5', body: 'b', labels: ['docs-sync'] };

    test('posts the title, body and labels and returns the new issue', async () => {
      const { api: a, calls } = api([{ status: 201, body: { number: 9, labels: [{ name: 'docs-sync' }] } }]);
      await expect(a.create(doc)).resolves.toEqual({ number: 9, labels: [{ name: 'docs-sync' }] });
      expect(calls[0].url).toBe('https://api.github.com/repos/wolfware-labs/artic-docs/issues');
      expect(calls[0].init.method).toBe('POST');
      expect(JSON.parse(String(calls[0].init.body))).toEqual(doc);
    });

    test.each([200, 403, 422, 500])('throws on a %s answer', async (status) => {
      const { api: a } = api([{ status, body: {} }]);
      await expect(a.create(doc)).rejects.toThrow(String(status));
    });
  });

  describe('every request', () => {
    const calls = async (token: string | null) => {
      const { api: a, calls } = api((url) => {
        if (url.endsWith('/graphql')) return { body: { data: { repository: { issue: { timelineItems: { nodes: [] } } } } } };
        if (url.includes('?')) return { body: [] };
        if (url.endsWith('/artic-docs/issues')) return { status: 201, body: {} };
        return { body: {} };
      }, token);
      await a.issue(1);
      await a.closer(1);
      await a.docsIssues();
      await a.create({ title: 't', body: 'b', labels: [DOCS_LABEL] });
      expect(calls).toHaveLength(4);
      return calls;
    };

    test('has the headers, a timeout signal, and the token as a bearer', async () => {
      for (const { init } of await calls('secret-token')) {
        const headers = init.headers as Record<string, string>;
        expect(headers.Accept).toBe('application/vnd.github+json');
        expect(headers['User-Agent']).toBeTruthy();
        expect(headers.Authorization).toBe('Bearer secret-token');
        expect(init.signal).toBeInstanceOf(AbortSignal);
      }
    });

    test('sends no Authorization header without a token', async () => {
      for (const { init } of await calls(null)) {
        expect(Object.keys(init.headers as object)).not.toContain('Authorization');
        expect(init.signal).toBeInstanceOf(AbortSignal);
      }
    });
  });

  test.each([
    ['a timeout', new DOMException('The operation timed out', 'TimeoutError')],
    ['a network error', new TypeError('fetch failed')],
  ])('names the call when the request itself fails with %s', async (_name, failure) => {
    const rejecting = (async () => {
      throw failure;
    }) as unknown as typeof globalThis.fetch;
    const a = githubApi({ fetch: rejecting, token: 't', docsRepo });
    await expect(a.issue(417)).rejects.toThrow(`issue 417: ${failure.message}`);
    await expect(a.docsIssues()).rejects.toThrow(`the docs issue listing: ${failure.message}`);
  });

  test('a failure message never holds the token', async () => {
    const { api: a } = api([{ status: 500 }], 'secret-token');
    const error = await a.issue(1).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain('secret-token');
  });
});

describe('syncDocsIssue', () => {
  const PR = 'https://github.com/wolfware-labs/artic/pull/430';
  // A fake of the four calls githubApi returns, recording each.
  const fakeApi = (over: Record<string, unknown> = {}) => ({
    issue: vi.fn(async () => issue({}, ['type:feature'])),
    closer: vi.fn(async () => PR as string | null),
    docsIssues: vi.fn(async () => [] as Record<string, unknown>[]),
    create: vi.fn(async (doc: { labels: string[] }) => ({
      number: 9,
      html_url: 'https://github.com/wolfware-labs/artic-docs/issues/9',
      labels: doc.labels.map((name) => ({ name })),
    })),
    ...over,
  });

  test('files the docs issue it built, with the closing pull request', async () => {
    const api = fakeApi();
    const result = await syncDocsIssue({ number: 417, api });
    expect(result).toEqual({ outcome: 'filed', url: 'https://github.com/wolfware-labs/artic-docs/issues/9', warnings: [] });
    expect(api.issue).toHaveBeenCalledWith(417);
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.create).toHaveBeenCalledWith(docsIssue(issue({}, ['type:feature']), PR));
  });

  test('files nothing when a docs issue exists, and says where it is', async () => {
    const api = fakeApi({
      docsIssues: vi.fn(async () => [{ title: 'docs: reflect artic#417', body: '', html_url: 'https://github.com/wolfware-labs/artic-docs/issues/3' }]),
    });
    const result = await syncDocsIssue({ number: 417, api });
    expect(result).toEqual({ outcome: 'exists', url: 'https://github.com/wolfware-labs/artic-docs/issues/3', warnings: [] });
    expect(api.create).not.toHaveBeenCalled();
    // The listing comes first, so an issue that exists costs no closer read.
    expect(api.closer).not.toHaveBeenCalled();
  });

  test('skips with the reason and reads nothing more', async () => {
    const api = fakeApi({ issue: vi.fn(async () => issue({}, ['type:infra'])) });
    const result = await syncDocsIssue({ number: 417, api });
    expect(result.outcome).toBe('skipped');
    expect(result.reason).toMatch(/type:infra/);
    expect(api.docsIssues).not.toHaveBeenCalled();
    expect(api.closer).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
  });

  test('a dry run reads everything, writes nothing, and reports what it would file', async () => {
    const api = fakeApi();
    const result = await syncDocsIssue({ number: 417, api, dryRun: true });
    expect(result).toEqual({ outcome: 'would-file', title: 'docs: reflect artic#417', body: docsIssue(issue({}, ['type:feature']), PR).body, warnings: [] });
    expect(api.create).not.toHaveBeenCalled();
  });

  test('files without the pull request link and warns when the closer cannot be read', async () => {
    const api = fakeApi({ closer: vi.fn(async () => { throw new Error('GitHub answered 502 for the closer'); }) });
    const result = await syncDocsIssue({ number: 417, api });
    expect(result.outcome).toBe('filed');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('502');
    expect(api.create).toHaveBeenCalledWith(docsIssue(issue({}, ['type:feature']), null));
  });

  test('files nothing when the listing cannot be read', async () => {
    const api = fakeApi({ docsIssues: vi.fn(async () => { throw new Error('listing failed'); }) });
    await expect(syncDocsIssue({ number: 417, api })).rejects.toThrow('listing failed');
    expect(api.create).not.toHaveBeenCalled();
  });

  test('throws when the new issue lacks the docs label, so the next dispatch cannot duplicate unseen', async () => {
    const filed = 'https://github.com/wolfware-labs/artic-docs/issues/9';
    const api = fakeApi({ create: vi.fn(async () => ({ number: 9, html_url: filed, labels: [] })) });
    const error = await syncDocsIssue({ number: 417, api }).catch((e: Error) => e);
    expect((error as Error).message).toContain(filed);
    expect((error as Error).message).toMatch(/add the docs-sync label to it before rerunning/);
  });

  test('throws when the issue cannot be read', async () => {
    const api = fakeApi({ issue: vi.fn(async () => { throw new Error('GitHub answered 404 for issue 417'); }) });
    await expect(syncDocsIssue({ number: 417, api })).rejects.toThrow('404');
    expect(api.docsIssues).not.toHaveBeenCalled();
  });

  test('throws for a pull request number', async () => {
    const api = fakeApi({ issue: vi.fn(async () => issue({ pull_request: {} })) });
    await expect(syncDocsIssue({ number: 417, api })).rejects.toThrow(/pull request/);
  });
});

describe('outcomeLines', () => {
  const url = 'https://github.com/wolfware-labs/artic-docs/issues/9';

  test.each([
    ['filed', { outcome: 'filed', url, warnings: [] }, `Filed ${url} for artic#417`],
    ['exists', { outcome: 'exists', url, warnings: [] }, `artic#417 already has ${url}`],
    ['skipped', { outcome: 'skipped', reason: 'the issue is still open', warnings: [] }, '::warning::artic#417 needs no docs issue: the issue is still open'],
  ])('prints the %s outcome', (_name, result, line) => {
    expect(outcomeLines(result as never, 417)).toEqual([line]);
  });

  test('would-file prints the title and the body, one line each', () => {
    const lines = outcomeLines({ outcome: 'would-file', title: 'docs: reflect artic#417', body: 'a\nb', warnings: [] } as never, 417);
    expect(lines).toEqual(['Would file "docs: reflect artic#417" for artic#417:', '', 'a', 'b']);
  });

  test.each(['filed', 'exists', 'would-file'])('puts each warning first, as an annotation on one line, for %s', (outcome) => {
    const result = { outcome, url, title: 't', body: 'b', warnings: ['no link\nsecond ::error::line', 'other'] };
    const lines = outcomeLines(result as never, 417);
    expect(lines.slice(0, 2)).toEqual(['::warning::no link second ::error::line', '::warning::other']);
    expect(lines.every((l) => !l.includes('\n'))).toBe(true);
  });

  test('a skip reason with a line break stays on one annotation line', () => {
    const lines = outcomeLines({ outcome: 'skipped', reason: 'a\nb', warnings: ['w'] } as never, 5);
    expect(lines).toEqual(['::warning::w', '::warning::artic#5 needs no docs issue: a b']);
  });
});
