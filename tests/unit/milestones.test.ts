import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import snapshot from '../../src/data/roadmap.snapshot.json';
import { milestoneNotes } from '../../src/data/milestone-notes';
import {
  cardCopy, issueCount, loadRoadmap, milestoneStatus, parseSnapshot, parseTitle, progress, roadmapView,
} from '../../src/lib/milestones';

const MILESTONES_URL =
  'https://api.github.com/repos/wolfware-labs/artic/milestones?state=all&per_page=100';

type Answer = { body: unknown; status?: number } | Error;

const milestoneBody = [
  { number: 2, title: 'M1 B', html_url: 'https://x/2', open_issues: 1, closed_issues: 2 },
  { number: 1, title: 'M0 A', html_url: 'https://x/1', open_issues: 0, closed_issues: 5 },
];

function router(answer: Answer = { body: milestoneBody }) {
  return vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) => {
    expect(String(url)).toBe(MILESTONES_URL);
    if (answer instanceof Error) throw answer;
    const body = typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body);
    return new Response(body, { status: answer.status ?? 200 });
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

describe('issueCount', () => {
  it('says issue for one and issues otherwise', () => {
    expect(issueCount(1)).toBe('1 issue');
    expect(issueCount(0)).toBe('0 issues');
    expect(issueCount(9)).toBe('9 issues');
  });
});

describe('parseSnapshot', () => {
  it('requires only the milestones', () => {
    const data = { milestones: snapshot.milestones };
    expect(parseSnapshot(data)).toEqual(data);
    expect(snapshot).toEqual(data);
  });

  it.each([null, {}, { milestones: [] }, { milestones: {} }])('rejects invalid snapshot data', (raw) => {
    expect(() => parseSnapshot(raw)).toThrow(/roadmap\.snapshot\.json/);
  });

  it.each([{ number: '1' }, { url: null }, { open: -1 }, { closed: 2.5 }, { title: null }])(
    'names a malformed snapshot row', (fields) => {
      expect(() => parseSnapshot({ milestones: [{ ...snapshot.milestones[0], ...fields }] }))
        .toThrow(/milestones\[0\]/);
    },
  );
});

describe('loadRoadmap', () => {
  beforeEach(() => {
    vi.stubEnv('ROADMAP_OFFLINE', '');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('reads only the milestones and maps live data in GitHub number order', async () => {
    const fetch = router();
    const data = await loadRoadmap({ fetch, token: 'abc' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(MILESTONES_URL, expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer abc' }),
      signal: expect.any(AbortSignal),
    }));
    expect(data).toEqual({ milestones: [
      { number: 1, title: 'M0 A', url: 'https://x/1', open: 0, closed: 5 },
      { number: 2, title: 'M1 B', url: 'https://x/2', open: 1, closed: 2 },
    ] });
    expect(console.warn).not.toHaveBeenCalled();
  });

  it.each<Answer>([
    new Error('offline'), { body: {}, status: 403 }, { body: [] }, { body: '<html>' },
    ...[{ open_issues: -1 }, { closed_issues: 1.5 }, { closed_issues: null }].map((row) =>
      ({ body: [{ ...milestoneBody[0], ...row }] })),
  ])('uses the snapshot when the milestones request fails or returns malformed data', async (answer) => {
    expect(await loadRoadmap({ fetch: router(answer) })).toEqual(snapshot);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it.each(['Backlog', 'M8 Web'])('falls back when the live tracker has only %s and no MVP', async (title) => {
    const fetch = router({ body: [{ ...milestoneBody[0], title }] });
    expect(await loadRoadmap({ fetch })).toEqual(snapshot);
    expect(console.warn).toHaveBeenCalledWith(expect.stringMatching(/using the committed snapshot.*MVP/));
  });

  it('reads the snapshot without a request in offline mode', async () => {
    vi.stubEnv('ROADMAP_OFFLINE', '1');
    const fetch = router();
    expect(await loadRoadmap({ fetch })).toEqual(snapshot);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('roadmap stages', () => {
  afterEach(() => vi.restoreAllMocks());

  it('assigns every snapshot milestone once and puts Web in the stable stage', () => {
    const warn = vi.spyOn(console, 'warn');
    const stages = roadmapView(snapshot);
    expect(warn).not.toHaveBeenCalled();
    expect(stages.map((stage) => [stage.name, stage.items.map((item) => item.n)])).toEqual([
      ['MVP', [0, 1, 2, 3, 4]], ['Feature complete', [5, 6, 7, 9, 10]], ['1.0', [8]],
    ]);
    expect(stages.flatMap((stage) => stage.items.map((item) => item.number)).sort((a, b) => a - b))
      .toEqual(snapshot.milestones.map((m) => m.number).sort((a, b) => a - b));
    for (const stage of stages) {
      for (const item of stage.items) {
        expect(item.note).toBe(milestoneNotes[item.number]);
        expect(item.note.trim()).not.toBe('');
        expect(item.total).toBeGreaterThan(0);
      }
    }
  });

  it('uses numeric M-codes, retains GitHub numbers and groups duplicate live codes in number order', () => {
    const theme = snapshot.milestones.find((m) => m.number === 10)!;
    const stages = roadmapView({ milestones: [
      { ...theme, title: 'M05 Another theme', number: 12 }, ...snapshot.milestones,
    ] });
    expect(stages[1].items.filter((m) => m.n === 5).map((m) => m.number)).toEqual([10, 12]);
  });

  it('names missing, unassigned and uncoded tracker milestones and omits empty stages', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const web = snapshot.milestones.find((m) => m.number === 11)!;
    const stages = roadmapView({ milestones: [web, { ...web, title: 'M42 Future' }, { ...web, title: 'Backlog' }] });
    expect(stages.map((stage) => stage.name)).toEqual(['1.0']);
    const warnings = warn.mock.calls.flat().join(' ');
    for (const pattern of [/\bM0\b/, /M42 Future/, /Backlog/]) expect(warnings).toMatch(pattern);
  });

  it('sums issue counts before rounding the stage percentage down', () => {
    expect(progress([{ closed: 2, open: 1 }, { closed: 3, open: 5 }]))
      .toEqual({ closed: 5, total: 11, percent: 45 });
    expect(progress([{ open: 0, closed: 0 }])).toEqual({ closed: 0, total: 0, percent: 0 });
  });
});

describe('cardCopy', () => {
  it('uses Done for completed cards and shows their final count', () => {
    expect(cardCopy({ status: 'done', closed: 9, total: 9 })).toEqual({ label: 'Done', count: '9 of 9 issues', bar: false });
  });
  it('shows progress only on a started card', () => {
    expect(cardCopy({ status: 'in-progress', closed: 7, total: 18 })).toEqual({ label: 'In progress', count: '7 of 18 issues', bar: true });
    expect(cardCopy({ status: 'planned', closed: 0, total: 1 })).toEqual({ label: 'Planned', count: '1 issue', bar: false });
  });
});
