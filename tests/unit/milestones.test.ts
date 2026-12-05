import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import snapshot from '../../src/data/roadmap.snapshot.json';
import {
  issueCount,
  loadRoadmap,
  milestoneStatus,
  parseSnapshot,
  parseTitle,
  releaseCount,
  releaseOf,
  roadmapView,
  type Milestone,
} from '../../src/lib/milestones';

const MILESTONES_URL =
  'https://api.github.com/repos/wolfware-labs/artic/milestones?state=all&per_page=100';

type Answer = { body: unknown; status?: number } | Error;

const milestoneBody = [
  { number: 2, title: 'M1 B', html_url: 'https://x/2', open_issues: 1, closed_issues: 2 },
  { number: 1, title: 'M0 A', html_url: 'https://x/1', open_issues: 0, closed_issues: 5 },
];
const search = (total: unknown, incomplete: unknown = false): Answer => ({
  body: { total_count: total, incomplete_results: incomplete, items: [] },
});

/**
 * A fetch stub that answers the milestones URL and the two release searches. Each answer
 * can be overridden; an Error makes that request reject.
 */
function router(over: { milestones?: Answer; open?: Answer; closed?: Answer } = {}) {
  const answers = {
    milestones: over.milestones ?? { body: milestoneBody },
    open: over.open ?? search(60),
    closed: over.closed ?? search(66),
  };
  return vi.fn(async (url: string, _init?: RequestInit) => {
    const q = url === MILESTONES_URL ? '' : (new URL(url).searchParams.get('q') ?? '');
    const key = url === MILESTONES_URL ? 'milestones' : q.includes('is:open') ? 'open' : 'closed';
    const a = answers[key];
    if (a instanceof Error) throw a;
    const text = typeof a.body === 'string' ? a.body : JSON.stringify(a.body);
    return new Response(text, { status: a.status ?? 200 });
  });
}

describe('milestoneStatus', () => {
  it('is done when nothing is open and something closed', () => {
    expect(milestoneStatus({ number: 1, title: '', url: '', open: 0, closed: 33 })).toBe('done');
  });
  it('is in progress when some closed and some open', () => {
    expect(milestoneStatus({ number: 2, title: '', url: '', open: 11, closed: 16 })).toBe('in-progress');
  });
  it('is planned when nothing closed', () => {
    expect(milestoneStatus({ number: 3, title: '', url: '', open: 16, closed: 0 })).toBe('planned');
  });
});

describe('parseTitle', () => {
  it('splits the code, its number and the name', () => {
    expect(parseTitle('M10 Language server')).toEqual({ code: 'M10', n: 10, name: 'Language server' });
  });
  it('reads leading zeros and extra whitespace', () => {
    expect(parseTitle('  M05   Theme ')).toEqual({ code: 'M05', n: 5, name: 'Theme' });
  });
  it('keeps a title without a code whole', () => {
    expect(parseTitle('Backlog')).toEqual({ code: '', n: undefined, name: 'Backlog' });
  });
  it.each(['m5 Theme', 'M5: Theme', 'M5-Theme', 'Milestone 5'])('finds no code in %j', (title) => {
    expect(parseTitle(title).n).toBeUndefined();
  });
});

describe('releaseOf', () => {
  it('puts M0 to M4 in 0.1', () => {
    expect([0, 1, 2, 3, 4].map((n) => releaseOf(n))).toEqual(['0.1', '0.1', '0.1', '0.1', '0.1']);
  });
  it('gives each later milestone its own minor release', () => {
    expect([5, 6, 7, 8, 9, 10].map((n) => releaseOf(n))).toEqual([
      '0.2',
      '0.3',
      '0.4',
      '0.5',
      '0.6',
      '0.7',
    ]);
  });
});

describe('issueCount', () => {
  it('says issue for one and issues otherwise', () => {
    expect(issueCount(1)).toBe('1 issue');
    expect(issueCount(0)).toBe('0 issues');
    expect(issueCount(9)).toBe('9 issues');
  });
});

describe('releaseCount', () => {
  it.each(['open', 'closed'] as const)('searches the %s issues of the 0.1 label, one per page', async (state) => {
    const get = vi.fn(async (_url: string): Promise<unknown> => ({ total_count: 7, incomplete_results: false }));
    expect(await releaseCount(state, get)).toBe(7);
    const url = new URL(get.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://api.github.com/search/issues');
    expect(url.searchParams.get('q')).toBe(
      `repo:wolfware-labs/artic is:issue label:"release:0.1" is:${state}`,
    );
    expect(url.searchParams.get('per_page')).toBe('1');
  });
});

describe('parseSnapshot', () => {
  it('accepts the committed snapshot', () => {
    expect(parseSnapshot(snapshot).milestones.length).toBeGreaterThan(0);
  });
  it('names the file and the field when the release counts are missing', () => {
    expect(() => parseSnapshot({ milestones: snapshot.milestones })).toThrow(
      /src\/data\/roadmap\.snapshot\.json.*release/,
    );
  });
  it('names the file and the item when a milestone is malformed', () => {
    const bad = {
      ...snapshot,
      milestones: [{ number: 1, title: 'M0 A', url: 'https://x', open: -1, closed: 0 }],
    };
    expect(() => parseSnapshot(bad)).toThrow(/src\/data\/roadmap\.snapshot\.json.*milestones\[0\]/);
  });
});

describe('loadRoadmap', () => {
  beforeEach(() => vi.stubEnv('ROADMAP_OFFLINE', ''));
  afterEach(() => vi.unstubAllEnvs());
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const fallback = parseSnapshot(snapshot);
  const one = (m: Record<string, unknown>): Answer => ({
    body: [{ number: 1, title: 'A', html_url: 'https://x/1', open_issues: 0, closed_issues: 1, ...m }],
  });

  const fallbacks: [string, Parameters<typeof router>[0]][] = [
    ['the search call rejects', { open: new Error('offline') }],
    ['the search answers 403', { closed: { body: { message: 'rate limited' }, status: 403 } }],
    ['the search answers 422', { open: { body: { message: 'bad query' }, status: 422 } }],
    ['total_count is missing', { open: { body: { incomplete_results: false } } }],
    ['total_count is negative', { open: search(-1) }],
    ['total_count is fractional', { closed: search(1.5) }],
    ['total_count is a string', { closed: search('66') }],
    ['incomplete_results is true', { open: search(60, true) }],
    ['incomplete_results is missing', { open: { body: { total_count: 60 } } }],
    ['the search answers HTML', { open: { body: '<html>' } }],
    ['the milestones call fails while both searches succeed', { milestones: new Error('offline') }],
    ['the milestones answer 403', { milestones: { body: { message: 'rate limited' }, status: 403 } }],
    ['the milestones list is empty', { milestones: { body: [] } }],
    ['a milestone lacks closed_issues', { milestones: one({ closed_issues: undefined }) }],
    ['a milestone has negative open_issues', { milestones: one({ open_issues: -1 }) }],
    ['a milestone has fractional closed_issues', { milestones: one({ closed_issues: 0.5 }) }],
  ];

  it.each(fallbacks)('returns the whole snapshot with one warning when %s', async (_name, over) => {
    warn.mockClear();
    const got = await loadRoadmap({ fetch: router(over) as never, token: '' });
    expect(got).toEqual(fallback);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('maps the milestones, sorted by number, with the release counts', async () => {
    warn.mockClear();
    expect(await loadRoadmap({ fetch: router() as never, token: '' })).toEqual({
      milestones: [
        { number: 1, title: 'M0 A', url: 'https://x/1', open: 0, closed: 5 },
        { number: 2, title: 'M1 B', url: 'https://x/2', open: 1, closed: 2 },
      ],
      release: { open: 60, closed: 66 },
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('sends the token as a bearer header on all three requests', async () => {
    const f = router();
    await loadRoadmap({ fetch: f as never, token: 'abc' });
    expect(f).toHaveBeenCalledTimes(3);
    for (const [, init] of f.mock.calls) {
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer abc');
    }
  });

  it('skips every request when ROADMAP_OFFLINE is set', async () => {
    vi.stubEnv('ROADMAP_OFFLINE', '1');
    const f = router();
    expect(await loadRoadmap({ fetch: f as never, token: '' })).toEqual(fallback);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('roadmapView', () => {
  const ms = (number: number, title: string, open: number, closed: number): Milestone => ({
    number,
    title,
    url: `https://x/${number}`,
    open,
    closed,
  });
  // Shaped like the live tracker: GitHub numbers out of code order, M5 and M8 added last.
  const tracker = [
    ms(1, 'M0 Foundations', 0, 33),
    ms(2, 'M1 First pixels', 0, 30),
    ms(3, 'M2 Both paths', 16, 3),
    ms(4, 'M3 Interaction', 33, 0),
    ms(5, 'M4 Styling', 11, 0),
    ms(6, 'M6 Data', 18, 0),
    ms(7, 'M7 Mobile', 18, 0),
    ms(8, 'M9 Accessibility and polish', 25, 0),
    ms(9, 'M10 Language server', 18, 0),
    ms(10, 'M5 Theme', 9, 0),
    ms(11, 'M8 Web', 0, 0),
  ];
  const notes = { 1: 'Signals', 10: 'Themes' };
  const release = { open: 60, closed: 66 };
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

  it('puts M0 to M4 on the track and M5 to M10 after it, in code order', () => {
    const v = roadmapView({ milestones: tracker, release }, notes);
    expect(v.track.map((m) => m.code)).toEqual(['M0', 'M1', 'M2', 'M3', 'M4']);
    expect(v.after.map((m) => m.code)).toEqual(['M5', 'M6', 'M7', 'M8', 'M9', 'M10']);
    expect(v.after.map((m) => m.release)).toEqual(['0.2', '0.3', '0.4', '0.5', '0.6', '0.7']);
  });

  it('takes the 0.1 figures from the label counts, not the track', () => {
    const v = roadmapView({ milestones: tracker, release }, notes);
    expect(v.release).toEqual({ closed: 66, total: 126, percent: 52 });
  });

  it('rounds the percent down', () => {
    const v = roadmapView({ milestones: tracker, release: { open: 1, closed: 125 } }, notes);
    expect(v.release.percent).toBe(99);
  });

  it('gives 0 percent when there are no issues', () => {
    const v = roadmapView({ milestones: tracker, release: { open: 0, closed: 0 } }, notes);
    expect(v.release).toEqual({ closed: 0, total: 0, percent: 0 });
    const web = v.after.find((m) => m.code === 'M8');
    expect(web).toMatchObject({ total: 0, percent: 0 });
  });

  it('carries status, percent, release and note on each item', () => {
    const v = roadmapView({ milestones: tracker, release }, notes);
    expect(v.track[0]).toMatchObject({
      status: 'done',
      percent: 100,
      release: '0.1',
      note: 'Signals',
      name: 'Foundations',
    });
    expect(v.track[2]).toMatchObject({ status: 'in-progress', percent: 15, total: 19, note: '' });
    expect(v.after[0]).toMatchObject({ code: 'M5', number: 10, status: 'planned', note: 'Themes' });
  });

  it('leaves out a milestone with no code and names it in one warning', () => {
    warn.mockClear();
    const v = roadmapView({ milestones: [...tracker, ms(12, 'Backlog', 3, 0)], release }, notes);
    expect([...v.track, ...v.after].map((m) => m.number)).not.toContain(12);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('Backlog');
  });

  it('shows two milestones with one code, by GitHub number', () => {
    const v = roadmapView({ milestones: [ms(12, 'M5 Theme again', 1, 0), ...tracker], release }, notes);
    expect(v.after.filter((m) => m.code === 'M5').map((m) => m.number)).toEqual([10, 12]);
  });
});
