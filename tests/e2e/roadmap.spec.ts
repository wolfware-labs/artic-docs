import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { releaseCopy } from '../../src/data/milestone-notes';
import {
  contrast,
  expectNoHorizontalScroll,
  over,
  paintedBackground,
  parseColor,
  textSamples,
} from './helpers';

type Milestone = { number: number; title: string; url: string; open: number; closed: number };

// The e2e build sets ROADMAP_OFFLINE=1 (see playwright.config.ts), so the page shows
// exactly this snapshot. Expected figures are worked out here, not by the page's code.
const snapshot = JSON.parse(readFileSync('src/data/roadmap.snapshot.json', 'utf8')) as {
  milestones: Milestone[];
  current: { release: string; open: number; closed: number };
};
const codeOf = (m: Milestone) => Number(/^M(\d+)\s/.exec(m.title)?.[1]);
const byCode = [...snapshot.milestones].sort((a, b) => codeOf(a) - codeOf(b));
const track = byCode.filter((m) => codeOf(m) <= 4);
const after = byCode.filter((m) => codeOf(m) > 4);
const nameOf = (m: Milestone) => m.title.replace(/^M\d+\s+/, '');
const total = (m: Milestone) => m.open + m.closed;
const plural = (n: number) => `${n} ${n === 1 ? 'issue' : 'issues'}`;
const stateOf = (m: Milestone) =>
  m.closed > 0 && m.open === 0 ? 'Done' : m.closed > 0 ? 'In progress' : 'Planned';

const columns = async (page: Page, selector: string) => {
  const tops = await page
    .locator(selector)
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  return tops.filter((t) => t === tops[0]).length;
};

test.describe('roadmap', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('the snapshot the page shows tracks 0.1', () => {
    expect(snapshot.current.release).toBe('0.1');
  });

  test('the track lists M0 to M4 in order, each linking to its milestone', async ({ page }) => {
    const items = page.locator('#roadmap .track [data-code]');
    await expect(items).toHaveCount(5);
    expect(await items.evaluateAll((els) => els.map((e) => e.getAttribute('data-code')))).toEqual([
      'M0',
      'M1',
      'M2',
      'M3',
      'M4',
    ]);
    for (const m of track) {
      const el = page.locator(`#roadmap .track [data-milestone="${m.number}"]`);
      await expect(el.locator('h4 a')).toHaveText(nameOf(m));
      await expect(el.locator('h4 a')).toHaveAttribute('href', m.url);
      await expect(el.locator('.state')).toHaveText(`M${codeOf(m)} · ${stateOf(m)}`);
      await expect(el.locator('.cnt')).toHaveText(`${m.closed} of ${plural(total(m))}`);
      await expect(el.getByRole('img', { name: `${m.closed} of ${plural(total(m))}` })).toBeVisible();
    }
  });

  test('the 0.1 card shows the label counts and the four highlights', async ({ page }) => {
    const { open, closed } = snapshot.current;
    const card = page.locator('#roadmap .release');
    await expect(card.locator('.ver')).toHaveText('0.1');
    await expect(card.locator('.pct')).toHaveText(`${Math.floor((100 * closed) / (open + closed))}%`);
    await expect(card.locator('.closed')).toHaveText(`${closed} of ${open + closed} issues closed`);
    await expect(card.getByRole('img', { name: `${closed} of ${open + closed} issues closed` })).toBeVisible();
    const copy = releaseCopy['0.1'];
    await expect(page.locator('#roadmap h2')).toHaveText('The road to artic 0.1.');
    await expect(page.locator('#roadmap .one')).toHaveText(
      `${copy.lede} 0.1 is milestones M0 to M4, every issue labelled release:0.1. The bars move as issues close.`,
    );
    await expect(card.locator('.pill')).toHaveText('MVP · desktop');
    await expect(card.locator('h3')).toHaveText('Build and style a real desktop app in XAML and Rust.');
    await expect(card.locator('.sub')).toHaveText('Windows, macOS and Linux.');
    await expect(card.locator('.highlights li b')).toHaveText(copy.highlights.map((h) => h.title));
    await expect(card.locator('.highlights li span')).toHaveText(copy.highlights.map((h) => h.text));
  });

  test('leaves out the copy the user removed', async ({ page }) => {
    const text = await page.locator('#roadmap').innerText();
    for (const gone of ['issues to go', 'Not in 0.1', 'ships as its own release', 'Want a note']) {
      expect(text).not.toContain(gone);
    }
  });

  test('heads the grid with every release', async ({ page }) => {
    await expect(page.locator('#roadmap .after > h3')).toHaveText('Every release on the way to 1.0');
  });

  test('lists M5 to M10 after 0.1, each tagged with its release', async ({ page }) => {
    const cards = page.locator('#roadmap .after [data-code]');
    await expect(cards).toHaveCount(after.length);
    expect(await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-code')))).toEqual(
      after.map((m) => `M${codeOf(m)}`),
    );
    await expect(cards.locator('.tag')).toHaveText([
      '0.2 release',
      '0.3 release',
      '0.4 release',
      '0.5 release',
      '0.6 release',
      '0.7 release',
    ]);
    for (const m of after) {
      const el = page.locator(`#roadmap .after [data-milestone="${m.number}"]`);
      await expect(el.locator('h4 a')).toHaveText(nameOf(m));
      await expect(el.locator('h4 a')).toHaveAttribute('href', m.url);
      // Every card after 0.1 is planned in this snapshot: no bar, the issue count alone.
      expect(stateOf(m)).toBe('Planned');
      await expect(el.locator('.state')).toHaveText(`M${codeOf(m)} · Planned`);
      await expect(el.locator('.cnt')).toHaveText(plural(total(m)));
      await expect(el.getByRole('img')).toHaveCount(0);
    }
  });

  test('shows no date', async ({ page }) => {
    const text = await page.locator('#roadmap').innerText();
    expect(text).not.toMatch(/\b20\d\d\b/);
    expect(text).not.toMatch(
      /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/,
    );
  });

  test('links to the spec, good first issues and the repo', async ({ page }) => {
    const links = page.locator('#roadmap .links a');
    await expect(links).toHaveText(['Read the spec', 'Good first issues', 'Star on GitHub']);
    await expect(links.nth(1)).toHaveAttribute('href', /good%20first%20issue|good-first-issue/);
  });

  for (const [width, trackCols, afterCols] of [
    [1440, 5, 3],
    [1024, 5, 3],
    [768, 1, 2],
    [375, 1, 1],
  ] as const) {
    test(`lays out ${trackCols} track and ${afterCols} card columns at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.locator('#roadmap').scrollIntoViewIfNeeded();
      expect(await columns(page, '#roadmap .track [data-code]')).toBe(trackCols);
      expect(await columns(page, '#roadmap .after [data-code]')).toBe(afterCols);
      await expectNoHorizontalScroll(page);
      const clipped = await page
        .locator('#roadmap h4')
        .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
      expect(clipped).toBe(0);
    });
  }

  test('keeps every text at 4.5:1 against its background', async ({ page }) => {
    const low = (await textSamples(page, '#roadmap'))
      .map((s) => ({ ...s, ratio: contrast(over(parseColor(s.color), paintedBackground(s)), paintedBackground(s)) }))
      .filter((s) => s.ratio < 4.5)
      .map((s) => `${s.text}: ${s.ratio.toFixed(2)}`);
    expect(low).toEqual([]);
  });

  // No card is released in the snapshot, so one is marked released in place; the
  // released look hangs on data-status. The text is checked against the lightest ice
  // facet (the overlay's brightest fill with a sheen streak over it).
  test('keeps a released card at 4.5:1 against its lightest ice', async ({ page }) => {
    const card = page.locator('#roadmap .after [data-code]').first();
    await card.evaluate((e) => e.setAttribute('data-status', 'done'));
    const ice: [number, number, number, number] = [0xdf, 0xf3, 0xf2, 0.12];
    const sheen: [number, number, number, number] = [255, 255, 255, 0.06];
    const low = (await textSamples(page, '#roadmap .after [data-code]:first-child'))
      .map((s) => {
        const bg = over(sheen, over(ice, paintedBackground(s)));
        return { ...s, ratio: contrast(over(parseColor(s.color), bg), bg) };
      })
      .filter((s) => s.ratio < 4.5)
      .map((s) => `${s.text}: ${s.ratio.toFixed(2)}`);
    expect(low).toEqual([]);
    expect(await card.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  });
});
