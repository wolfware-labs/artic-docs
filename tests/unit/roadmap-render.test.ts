import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Milestone, Roadmap } from '../../src/lib/milestones';

// Renders the roadmap section for release states the committed snapshot does not reach
// yet. The roadmap it loads is the one each describe sets here.
const data = vi.hoisted(() => ({ roadmap: undefined as Roadmap | undefined }));
vi.mock('../../src/lib/milestones', async (load) => ({
  ...(await load<typeof import('../../src/lib/milestones')>()),
  loadRoadmap: async () => data.roadmap,
}));

const ms = (number: number, title: string, open: number, closed: number): Milestone => ({
  number,
  title,
  url: `https://github.com/wolfware-labs/artic/milestone/${number}`,
  open,
  closed,
});

// Shaped like the tracker: GitHub numbers out of code order, every 0.1 milestone closed.
const shipped01 = [
  ms(1, 'M0 Foundations', 0, 33),
  ms(2, 'M1 First pixels', 0, 30),
  ms(3, 'M2 Both paths', 0, 20),
  ms(4, 'M3 Interaction', 0, 33),
  ms(5, 'M4 Styling', 0, 11),
  ms(6, 'M6 Data', 18, 0),
  ms(7, 'M7 Mobile', 18, 0),
  ms(8, 'M9 Accessibility and polish', 25, 0),
  ms(9, 'M10 Language server', 18, 0),
  ms(10, 'M5 Theme', 9, 0),
  ms(11, 'M8 Web', 7, 0),
];
// The 0.1 label holds one issue more than its milestones: the shipped card counts the label.
const released = [{ release: '0.1', open: 0, closed: 128 }];
const LABEL_QUERY = 'https://github.com/wolfware-labs/artic/issues?q=label%3A%22release%3A0.1%22';

const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

type Element = { attrs: Record<string, string>; html: string; text: string };

/** Every `<tag class="cls" ...>` with its attributes and inner HTML; it must not nest. */
function all(html: string, tag: string, cls: string): Element[] {
  const re = new RegExp(`<${tag} class="${cls}"([^>]*)>([\\s\\S]*?)</${tag}>`, 'g');
  return [...html.matchAll(re)].map(([, attrs, inner]) => ({
    attrs: Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])),
    html: inner,
    text: text(inner),
  }));
}

function one(html: string, tag: string, cls: string): Element {
  const found = all(html, tag, cls);
  expect(found, `<${tag} class="${cls}">`).toHaveLength(1);
  return found[0];
}

/** The text of the first `<tag class="cls">` inside `html`, or undefined. */
const part = (html: string, tag: string, cls: string) => all(html, tag, cls)[0]?.text;

/** What a grid card shows: the fields a reader sees, plus its ice and its bar. */
const card = (c: Element) => ({
  release: c.attrs['data-release'],
  code: c.attrs['data-code'],
  status: c.attrs['data-status'],
  state: part(c.html, 'span', 'state'),
  count: part(c.html, 'small', 'cnt'),
  ice: c.html.includes('class="ice-facets'),
  bar: /role="img"/.test(c.html),
});

/** Each heading level that comes more than one below the heading before it. */
function skippedLevels(html: string): string[] {
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map(([, n]) => Number(n));
  return levels.flatMap((n, i) =>
    i > 0 && n > levels[i - 1] + 1 ? [`h${levels[i - 1]} to h${n}`] : [],
  );
}

async function render(roadmap: Roadmap): Promise<string> {
  data.roadmap = roadmap;
  const { default: Roadmap } = await import('../../src/components/landing/Roadmap.astro');
  const container = await AstroContainer.create();
  return container.renderToString(Roadmap);
}

describe('the roadmap once 0.1 has shipped and 0.2 has not started', () => {
  let html = '';
  beforeAll(async () => {
    html = await render({
      milestones: shipped01,
      current: { release: '0.2', open: 9, closed: 0 },
      released,
    });
  });

  it('heads the section and the big card with 0.2', () => {
    expect(text(/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(html)![1])).toBe('The road to artic 0.2.');
    expect(part(html, 'span', 'ver')).toBe('0.2');
  });

  it('draws a plain card, named for its release, while 0.2 has no words', () => {
    const release = one(html, 'article', 'release');
    // A heading the eye does not need names it, so the track's h4s sit under an h3.
    expect(release.attrs['aria-labelledby']).toBe('release-title');
    expect(release.attrs['aria-label']).toBeUndefined();
    const title = /<h3 id="release-title"([^>]*)>([\s\S]*?)<\/h3>/.exec(release.html);
    expect(title?.[1]).toBe(' class="sr-only"');
    expect(text(title![2])).toBe('artic 0.2');
    expect(skippedLevels(html)).toEqual([]);
    expect(release.html).not.toContain('class="pill"');
    expect(release.html).not.toContain('class="highlights"');
    expect(part(html, 'p', 'one')).toBe(
      '0.2 is milestone M5, every issue labelled release:0.2. The bars move as issues close.',
    );
  });

  it("shows 0.2's label counts and its one milestone on the track", () => {
    expect(part(html, 'span', 'pct')).toBe('0%');
    expect(part(html, 'span', 'closed')).toBe('0 of 9 issues closed');
    const track = all(html, 'li', 'm');
    expect(track.map((m) => part(m.html, 'span', 'state'))).toEqual(['M5 · Planned']);
  });

  it('puts 0.1 first in the grid as one frozen card counted by its label', () => {
    const [first, ...rest] = all(html, 'li', 'card');
    expect(card(first)).toEqual({
      release: '0.1',
      code: 'M0–M4',
      status: 'done',
      state: 'M0–M4 · Released',
      count: '128 of 128 issues',
      ice: true,
      bar: false,
    });
    expect(first.html).toContain(`href="${LABEL_QUERY}"`);
    expect(part(first.html, 'a', 'ms')).toBe('MVP: build and style a desktop app');
    expect(rest.map((c) => [c.attrs['data-code'], card(c).state, card(c).ice])).toEqual([
      ['M5', 'M5 · Planned', false],
      ['M6', 'M6 · Planned', false],
      ['M7', 'M7 · Planned', false],
      ['M8', 'M8 · Planned', false],
      ['M9', 'M9 · Planned', false],
      ['M10', 'M10 · Planned', false],
    ]);
  });
});

describe('the roadmap while 0.2 is in progress', () => {
  let html = '';
  beforeAll(async () => {
    html = await render({
      milestones: shipped01.map((m) => (m.number === 10 ? { ...m, open: 4, closed: 5 } : m)),
      current: { release: '0.2', open: 4, closed: 5 },
      released,
    });
  });

  it("shows 0.2's progress on the big card and the track", () => {
    expect(part(html, 'span', 'pct')).toBe('55%');
    expect(part(html, 'span', 'closed')).toBe('5 of 9 issues closed');
    const [m5] = all(html, 'li', 'm');
    expect(part(m5.html, 'span', 'state')).toBe('M5 · In progress');
    expect(m5.html).toContain('aria-label="5 of 9 issues"');
  });

  it('gives the M5 card a bar and no ice', () => {
    const m5 = all(html, 'li', 'card').find((c) => c.attrs['data-code'] === 'M5')!;
    expect(card(m5)).toMatchObject({
      status: 'in-progress',
      state: 'M5 · In progress',
      count: '5 of 9 issues',
      ice: false,
      bar: true,
    });
  });
});

describe('the roadmap once every issue is closed', () => {
  const closed = shipped01.map((m) => ({ ...m, open: 0, closed: m.open + m.closed }));
  let html = '';
  beforeAll(async () => {
    html = await render({
      milestones: closed,
      current: { release: '0.7', open: 0, closed: 18 },
      released,
    });
  });

  it('stays on the last release, complete', () => {
    expect(skippedLevels(html)).toEqual([]);
    expect(text(/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(html)![1])).toBe('The road to artic 0.7.');
    expect(part(html, 'span', 'pct')).toBe('100%');
    expect(part(html, 'span', 'closed')).toBe('18 of 18 issues closed');
    expect(all(html, 'li', 'm').map((m) => part(m.html, 'span', 'state'))).toEqual(['M10 · Done']);
  });

  it('freezes every card in the grid', () => {
    const cards = all(html, 'li', 'card').map(card);
    expect(cards.map((c) => c.code)).toEqual(['M0–M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10']);
    for (const c of cards) {
      expect(c, c.code).toMatchObject({ status: 'done', ice: true, bar: false });
      expect(c.state).toBe(`${c.code} · Released`);
    }
    expect(cards.slice(1).map((c) => c.count)).toEqual([
      '9 of 9 issues',
      '18 of 18 issues',
      '18 of 18 issues',
      '7 of 7 issues',
      '25 of 25 issues',
      '18 of 18 issues',
    ]);
  });
});
