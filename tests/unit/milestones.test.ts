import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import snapshot from '../../src/data/roadmap.snapshot.json';
import { milestoneNotes, releaseCopy, releaseNotes } from '../../src/data/milestone-notes';
import {
  cardCopy,
  currentRelease,
  issueCount,
  loadRoadmap,
  milestoneStatus,
  parseSnapshot,
  parseTitle,
  releaseCount,
  releaseOf,
  roadmapView,
  trackSpan,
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

type Searches = Record<string, Answer>;

/**
 * A fetch stub that answers the milestones URL and the label searches, keyed by
 * `<label> <state>` ("release:0.1 open"). Each answer can be overridden; an Error makes
 * that request reject, and a search no answer covers fails the test.
 */
function router(over: { milestones?: Answer; searches?: Searches } = {}) {
  const searches: Searches = {
    'release:0.1 open': search(60),
    'release:0.1 closed': search(66),
    ...over.searches,
  };
  return vi.fn(async (url: string, _init?: RequestInit) => {
    let a: Answer | undefined;
    if (url === MILESTONES_URL) a = over.milestones ?? { body: milestoneBody };
    else {
      const q = new URL(url).searchParams.get('q') ?? '';
      const m = /label:"([^"]+)" is:(open|closed)$/.exec(q);
      a = m ? searches[`${m[1]} ${m[2]}`] : undefined;
      if (!a) throw new Error(`unexpected search ${q}`);
    }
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

describe('trackSpan', () => {
  it('names the first and last milestone of a track of several', () => {
    expect(trackSpan([{ code: 'M0' }, { code: 'M2' }, { code: 'M4' }])).toBe('milestones M0 to M4');
  });
  it('names the one milestone of a release of one', () => {
    expect(trackSpan([{ code: 'M5' }])).toBe('milestone M5');
  });
});

describe('releaseCount', () => {
  it.each(['open', 'closed'] as const)('searches the %s issues of a release label, one per page', async (state) => {
    const get = vi.fn(async (_url: string): Promise<unknown> => ({ total_count: 7, incomplete_results: false }));
    expect(await releaseCount('0.2', state, get)).toBe(7);
    const url = new URL(get.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://api.github.com/search/issues');
    expect(url.searchParams.get('q')).toBe(
      `repo:wolfware-labs/artic is:issue label:"release:0.2" is:${state}`,
    );
    expect(url.searchParams.get('per_page')).toBe('1');
  });
});

describe('currentRelease', () => {
  const counts = (table: Record<string, [number, number]>) =>
    vi.fn(async (release: string, state: 'open' | 'closed') => {
      const row = table[release];
      if (!row) throw new Error(`no counts for ${release}`);
      return state === 'open' ? row[0] : row[1];
    });

  it('is 0.1 while 0.1 has open issues', async () => {
    const count = counts({ '0.1': [60, 66] });
    expect(await currentRelease(['0.1', '0.2'], count)).toEqual({ release: '0.1', open: 60, closed: 66 });
  });

  it('moves to 0.2 once every 0.1 issue is closed', async () => {
    const count = counts({ '0.1': [0, 126], '0.2': [9, 0] });
    expect(await currentRelease(['0.1', '0.2', '0.3'], count)).toEqual({ release: '0.2', open: 9, closed: 0 });
  });

  it('skips a release with no issues at all', async () => {
    const count = counts({ '0.1': [0, 126], '0.2': [0, 0], '0.3': [5, 2] });
    expect(await currentRelease(['0.1', '0.2', '0.3'], count)).toEqual({ release: '0.3', open: 5, closed: 2 });
  });

  it('stays on the last release when every issue is closed', async () => {
    const count = counts({ '0.1': [0, 126], '0.2': [0, 9] });
    expect(await currentRelease(['0.1', '0.2'], count)).toEqual({ release: '0.2', open: 0, closed: 9 });
  });
});

describe('parseSnapshot', () => {
  it('accepts the committed snapshot', () => {
    expect(parseSnapshot(snapshot).milestones.length).toBeGreaterThan(0);
  });
  it('names the file and the field when the current release is missing', () => {
    expect(() => parseSnapshot({ milestones: snapshot.milestones })).toThrow(
      /src\/data\/roadmap\.snapshot\.json.*current/,
    );
  });
  it('names the field when the current release is not a release', () => {
    expect(() =>
      parseSnapshot({ ...snapshot, current: { release: 'next', open: 1, closed: 1 } }),
    ).toThrow(/src\/data\/roadmap\.snapshot\.json.*current\.release/);
  });
  it('names the field when no milestone ships in the current release', () => {
    expect(() =>
      parseSnapshot({ ...snapshot, current: { release: '0.9', open: 1, closed: 1 } }),
    ).toThrow(/src\/data\/roadmap\.snapshot\.json.*current\.release/);
  });
  it('names the file and the item when a milestone is malformed', () => {
    const bad = {
      ...snapshot,
      milestones: [{ number: 1, title: 'M0 A', url: 'https://x', open: -1, closed: 0 }],
    };
    expect(() => parseSnapshot(bad)).toThrow(/src\/data\/roadmap\.snapshot\.json.*milestones\[0\]/);
  });
  it('names the field when the released list is missing', () => {
    const { released: _, ...bare } = snapshot;
    expect(() => parseSnapshot(bare)).toThrow(/src\/data\/roadmap\.snapshot\.json.*released/);
  });
  it.each([
    ['not a release', { release: 'next', open: 0, closed: 5 }],
    ['open issues left', { release: '0.1', open: 1, closed: 5 }],
    ['a negative count', { release: '0.1', open: 0, closed: -1 }],
  ])('names the item when a released entry has %s', (_name, entry) => {
    expect(() => parseSnapshot({ ...snapshot, released: [entry] })).toThrow(
      /src\/data\/roadmap\.snapshot\.json.*released\[0\]/,
    );
  });
  // A release of several milestones shows as one card once shipped, counted by its label.
  it('names the field when a shipped release of several milestones has no label counts', () => {
    const shipped = snapshot.milestones.map((m) =>
      (parseTitle(m.title).n ?? 99) <= 4 ? { ...m, open: 0, closed: m.open + m.closed } : m,
    );
    const m5 = shipped.find((m) => parseTitle(m.title).n === 5)!;
    const current = { release: '0.2', open: m5.open, closed: m5.closed };
    expect(() => parseSnapshot({ milestones: shipped, current, released: [] })).toThrow(
      /src\/data\/roadmap\.snapshot\.json.*released/,
    );
    const released = [{ release: '0.1', open: 0, closed: 120 }];
    expect(parseSnapshot({ milestones: shipped, current, released }).released).toEqual(released);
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

  const withM5: Answer = {
    body: [
      ...milestoneBody,
      { number: 3, title: 'M5 C', html_url: 'https://x/3', open_issues: 9, closed_issues: 0 },
    ],
  };
  const open = (a: Answer) => ({ searches: { 'release:0.1 open': a } });
  const closed = (a: Answer) => ({ searches: { 'release:0.1 closed': a } });
  const fallbacks: [string, Parameters<typeof router>[0]][] = [
    ['the search call rejects', open(new Error('offline'))],
    ['the search answers 403', closed({ body: { message: 'rate limited' }, status: 403 })],
    ['the search answers 422', open({ body: { message: 'bad query' }, status: 422 })],
    ['total_count is missing', open({ body: { incomplete_results: false } })],
    ['total_count is negative', open(search(-1))],
    ['total_count is fractional', closed(search(1.5))],
    ['total_count is a string', closed(search('66'))],
    ['incomplete_results is true', open(search(60, true))],
    ['incomplete_results is missing', open({ body: { total_count: 60 } })],
    ['the search answers HTML', open({ body: '<html>' })],
    [
      'a later release search fails after 0.1 is all closed',
      {
        milestones: withM5,
        searches: { 'release:0.1 open': search(0), 'release:0.2 open': new Error('offline') },
      },
    ],
    [
      'the closed search of a shipped release fails',
      {
        milestones: withM5,
        searches: {
          'release:0.1 open': search(0),
          'release:0.1 closed': new Error('offline'),
          'release:0.2 open': search(9),
          'release:0.2 closed': search(0),
        },
      },
    ],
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
      current: { release: '0.1', open: 60, closed: 66 },
      released: [],
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('counts the next release once 0.1 is all closed', async () => {
    warn.mockClear();
    const f = router({
      milestones: withM5,
      searches: {
        'release:0.1 open': search(0),
        'release:0.1 closed': search(126),
        'release:0.2 open': search(9),
        'release:0.2 closed': search(0),
      },
    });
    const got = await loadRoadmap({ fetch: f as never, token: '' });
    expect(got.current).toEqual({ release: '0.2', open: 9, closed: 0 });
    // 0.1 (M0 and M1) shipped as one card, so its label's closed count comes along.
    expect(got.released).toEqual([{ release: '0.1', open: 0, closed: 126 }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('sends the token as a bearer header on every request', async () => {
    const f = router();
    await loadRoadmap({ fetch: f as never, token: 'abc' });
    expect(f).toHaveBeenCalledTimes(3);
    for (const [, init] of f.mock.calls) {
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer abc');
    }
  });

  // A request that hangs must end in the snapshot fallback, not a build that never ends.
  it('gives every request an abort signal for its timeout', async () => {
    const f = router();
    await loadRoadmap({ fetch: f as never, token: '' });
    expect(f).toHaveBeenCalledTimes(3);
    for (const [, init] of f.mock.calls) {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      expect(init?.signal?.aborted).toBe(false);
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
  const current = { release: '0.1', open: 60, closed: 66 };
  // The label counts fetchRoadmap reads for 0.1 once it has shipped.
  const shipped01 = { release: '0.1', open: 0, closed: 126 };
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

  it('puts M0 to M4 on the track and M5 to M10 after it, in code order', () => {
    const v = roadmapView({ released: [], milestones: tracker, current }, notes);
    expect(v.track.map((m) => m.code)).toEqual(['M0', 'M1', 'M2', 'M3', 'M4']);
    expect(v.after.map((m) => m.code)).toEqual(['M5', 'M6', 'M7', 'M8', 'M9', 'M10']);
    expect(v.after.map((m) => m.release)).toEqual(['0.2', '0.3', '0.4', '0.5', '0.6', '0.7']);
  });

  it('takes the 0.1 figures from the label counts, not the track', () => {
    const v = roadmapView({ released: [], milestones: tracker, current }, notes);
    expect(v.current).toEqual({ release: '0.1', closed: 66, total: 126, percent: 52 });
  });

  it('tracks the milestones of the current release once 0.1 has shipped', () => {
    const later = tracker.map((m) =>
      m.number === 3 ? { ...m, open: 0, closed: 19 } : m.number === 10 ? { ...m, open: 4, closed: 5 } : m,
    );
    const v = roadmapView(
      { released: [shipped01], milestones: later, current: { release: '0.2', open: 4, closed: 5 } },
      notes,
    );
    expect(v.current).toEqual({ release: '0.2', closed: 5, total: 9, percent: 55 });
    expect(v.track.map((m) => m.code)).toEqual(['M5']);
    expect(v.after.map((m) => m.code)).toEqual(['M5', 'M6', 'M7', 'M8', 'M9', 'M10']);
  });

  it("picks the current release's copy", () => {
    const copy = { pill: 'P', title: 'T', subtitle: 'S', lede: 'L', highlights: [] };
    const other = { ...copy, title: 'U' };
    const ms = tracker.map((m) => (parseTitle(m.title).n! <= 4 ? { ...m, open: 0, closed: m.open + m.closed } : m));
    const v = roadmapView(
      { released: [shipped01], milestones: ms, current: { release: '0.2', open: 9, closed: 0 } },
      notes,
      { '0.1': { name: 'MVP', text: 'x' } },
      { '0.1': other, '0.2': copy },
    );
    expect(v.copy).toBe(copy);
  });

  it('has no copy for a release with no entry', () => {
    const v = roadmapView({ released: [], milestones: tracker, current }, notes, {}, {});
    expect(v.copy).toBeUndefined();
  });

  it('shows nothing shipped while 0.1 is current', () => {
    expect(roadmapView({ released: [], milestones: tracker, current }, notes).shipped).toEqual([]);
  });

  it('moves the big card to 0.2 and puts 0.1 first in the grid once every 0.1 issue is closed', () => {
    const shippedTracker = tracker.map((m) =>
      parseTitle(m.title).n! <= 4 ? { ...m, open: 0, closed: m.open + m.closed } : m,
    );
    const v = roadmapView(
      {
        released: [{ release: '0.1', open: 0, closed: 126 }],
        milestones: shippedTracker,
        current: { release: '0.2', open: 9, closed: 0 },
      },
      notes,
      { '0.1': { name: 'MVP', text: 'Everything in 0.1.' } },
    );
    expect(v.current.release).toBe('0.2');
    expect(v.track.map((m) => m.code)).toEqual(['M5']);
    expect(v.shipped).toEqual([
      {
        release: '0.1',
        code: 'M0\u2013M4',
        name: 'MVP',
        note: 'Everything in 0.1.',
        closed: 126,
        total: 126,
        url: 'https://github.com/wolfware-labs/artic/issues?q=label%3A%22release%3A0.1%22',
      },
    ]);
  });

  // The tracker can grow a second milestone with a released code; the build must not fail
  // on it while its release has no card copy yet.
  it('names a shipped release with no card copy after its version and warns once', () => {
    warn.mockClear();
    const later = [...tracker, ms(12, 'M5 Theme extras', 0, 2)].map((m) =>
      parseTitle(m.title).n! <= 5 ? { ...m, open: 0, closed: m.open + m.closed } : m,
    );
    const v = roadmapView(
      {
        released: [shipped01, { release: '0.2', open: 0, closed: 11 }],
        milestones: later,
        current: { release: '0.3', open: 18, closed: 0 },
      },
      { ...notes, 12: 'Extras' },
      { '0.1': { name: 'MVP', text: 'Everything in 0.1.' } },
    );
    expect(v.shipped.map((r) => r.release)).toEqual(['0.1', '0.2']);
    expect(v.shipped[1]).toMatchObject({
      code: 'M5',
      name: 'artic 0.2',
      note: 'Themes Extras',
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toMatch(/0\.2.*releaseNotes/);
    // The shipped card stands for both M5 milestones; the grid does not repeat them.
    expect(v.after.map((m) => m.code)).toEqual(['M6', 'M7', 'M8', 'M9', 'M10']);
  });

  // The release label decides that a release shipped; an open issue left in one of its
  // milestones without the label must not make the Released card read "13 of 15".
  it('counts a shipped release from its label, not its milestones', () => {
    const shippedTracker = tracker.map((m) =>
      m.number === 3
        ? { ...m, open: 2, closed: 17 }
        : parseTitle(m.title).n! <= 4
          ? { ...m, open: 0, closed: m.open + m.closed }
          : m,
    );
    const v = roadmapView(
      {
        released: [{ release: '0.1', open: 0, closed: 124 }],
        milestones: shippedTracker,
        current: { release: '0.2', open: 9, closed: 0 },
      },
      notes,
      { '0.1': { name: 'MVP', text: 'Everything in 0.1.' } },
    );
    expect(v.shipped[0]).toMatchObject({ release: '0.1', closed: 124, total: 124 });
    expect(cardCopy({ status: 'done', ...v.shipped[0] }).count).toBe('124 of 124 issues');
  });

  // fetchRoadmap and parseSnapshot pick the shipped releases with the same rule as the view,
  // so a roadmap without their label counts is a bug here, never tracker data.
  it('refuses a shipped release of several milestones with no label counts', () => {
    const shippedTracker = tracker.map((m) =>
      parseTitle(m.title).n! <= 4 ? { ...m, open: 0, closed: m.open + m.closed } : m,
    );
    const roadmap = {
      released: [],
      milestones: shippedTracker,
      current: { release: '0.2', open: 9, closed: 0 },
    };
    expect(() => roadmapView(roadmap, notes, { '0.1': { name: 'MVP', text: 'x' } })).toThrow(
      'roadmap: release 0.1 has shipped but has no label counts',
    );
  });

  it('keeps a shipped single-milestone release as its own card', () => {
    const later = tracker.map((m) =>
      parseTitle(m.title).n! <= 5 ? { ...m, open: 0, closed: m.open + m.closed } : m,
    );
    const v = roadmapView(
      {
        released: [shipped01],
        milestones: later,
        current: { release: '0.3', open: 18, closed: 0 },
      },
      notes,
      { '0.1': { name: 'MVP', text: 'Everything in 0.1.' } },
    );
    expect(v.shipped.map((r) => r.release)).toEqual(['0.1']);
    expect(v.after[0]).toMatchObject({ code: 'M5', status: 'done' });
  });

  it('gives each card after 0.1 its state', () => {
    const later = tracker.map((m) =>
      m.number === 10 ? { ...m, open: 0, closed: 9 } : m.number === 6 ? { ...m, open: 11, closed: 7 } : m,
    );
    const v = roadmapView({ released: [], milestones: later, current }, notes);
    expect(v.after.slice(0, 3).map((m) => [m.code, m.status])).toEqual([
      ['M5', 'done'],
      ['M6', 'in-progress'],
      ['M7', 'planned'],
    ]);
  });

  it('rounds the percent down', () => {
    const v = roadmapView(
      { released: [], milestones: tracker, current: { release: '0.1', open: 1, closed: 125 } },
      notes,
    );
    expect(v.current.percent).toBe(99);
  });

  it('gives 0 percent when there are no issues', () => {
    const v = roadmapView(
      { released: [], milestones: tracker, current: { release: '0.1', open: 0, closed: 0 } },
      notes,
    );
    expect(v.current).toEqual({ release: '0.1', closed: 0, total: 0, percent: 0 });
    const web = v.after.find((m) => m.code === 'M8');
    expect(web).toMatchObject({ total: 0, percent: 0 });
  });

  it('carries status, percent, release and note on each item', () => {
    const v = roadmapView({ released: [], milestones: tracker, current }, notes);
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
    const milestones = [...tracker, ms(12, 'Backlog', 3, 0)];
    const v = roadmapView({ released: [], milestones, current }, notes);
    expect([...v.track, ...v.after].map((m) => m.number)).not.toContain(12);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('Backlog');
  });

  it('shows two milestones with one code, by GitHub number', () => {
    const milestones = [ms(12, 'M5 Theme again', 1, 0), ...tracker];
    const v = roadmapView({ released: [], milestones, current }, notes);
    expect(v.after.filter((m) => m.code === 'M5').map((m) => m.number)).toEqual([10, 12]);
  });
});

describe('the committed snapshot', () => {
  const data = parseSnapshot(snapshot);
  const coded = data.milestones.map((m) => ({ ...m, ...parseTitle(m.title) }));

  it('holds the milestones M0 to M10, once each', () => {
    const codes = coded.map((m) => m.n).sort((a, b) => (a ?? -1) - (b ?? -1));
    expect(codes).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("counts as many issues for the current release as its milestones hold", () => {
    const inRelease = coded.filter((m) => m.n !== undefined && releaseOf(m.n) === data.current.release);
    const sum = inRelease.reduce((s, m) => s + m.open + m.closed, 0);
    expect(data.current.open + data.current.closed).toBe(sum);
  });

  // The page has no placeholder for an empty milestone, so the site ships only once
  // every milestone has issues.
  it('has at least one issue in every milestone', () => {
    const empty = data.milestones.filter((m) => m.open + m.closed === 0).map((m) => m.title);
    expect(empty).toEqual([]);
  });

  it('has card copy for every release of several milestones', () => {
    const counts = new Map<string, number>();
    for (const m of coded) if (m.n !== undefined) counts.set(releaseOf(m.n), (counts.get(releaseOf(m.n)) ?? 0) + 1);
    const missing = [...counts].filter(([r, n]) => n > 1 && !releaseNotes[r]?.name.trim()).map(([r]) => r);
    expect(missing).toEqual([]);
  });

  it('has a note for every milestone', () => {
    const missing = data.milestones.filter((m) => !milestoneNotes[m.number]?.trim()).map((m) => m.title);
    expect(missing).toEqual([]);
  });
});

describe('releaseCopy', () => {
  it("has the current release's copy", () => {
    expect(releaseCopy[parseSnapshot(snapshot).current.release]).toBeDefined();
  });

  it('gives 0.1 its four highlights, each with a title and a text', () => {
    const { highlights } = releaseCopy['0.1'];
    expect(highlights).toHaveLength(4);
    expect(highlights[0].title).toBe('XAML: hot reload, then compile');
    for (const h of highlights) {
      expect(h.title.trim()).not.toBe('');
      expect(h.text.trim()).not.toBe('');
    }
  });
});

describe('cardCopy', () => {
  const item = (open: number, closed: number) => {
    const [m] = roadmapView(
      {
        released: [],
        milestones: [{ number: 10, title: 'M5 Theme', url: 'https://x/10', open, closed }],
        current: { release: '0.1', open: 0, closed: 0 },
      },
      {},
    ).after;
    return m;
  };

  it('marks a finished milestone released, with its count and no bar', () => {
    expect(cardCopy(item(0, 9))).toEqual({ label: 'Released', count: '9 of 9 issues', bar: false });
  });

  it('gives a milestone in progress a bar and its closed count', () => {
    expect(cardCopy(item(11, 7))).toEqual({ label: 'In progress', count: '7 of 18 issues', bar: true });
  });

  it('gives a planned milestone its issue count only', () => {
    expect(cardCopy(item(18, 0))).toEqual({ label: 'Planned', count: '18 issues', bar: false });
    expect(cardCopy(item(1, 0))).toEqual({ label: 'Planned', count: '1 issue', bar: false });
  });
});
