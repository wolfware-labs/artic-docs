import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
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
};
const codeOf = (m: Milestone) => Number(/^M(\d+)\s/.exec(m.title)?.[1]);
const byCode = [...snapshot.milestones].sort((a, b) => codeOf(a) - codeOf(b));
const track = byCode.filter((m) => [0, 1, 2, 3, 4].includes(codeOf(m)));
const feature = byCode.filter((m) => [5, 6, 7, 9, 10].includes(codeOf(m)));
const web = byCode.filter((m) => codeOf(m) === 8);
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

  test("the MVP track lists its milestones with links", async ({ page }) => {
    const items = page.locator('#roadmap .track [data-code]');
    await expect(items).toHaveCount(track.length);
    expect(await items.evaluateAll((els) => els.map((e) => e.getAttribute('data-code')))).toEqual(
      track.map((m) => `M${codeOf(m)}`),
    );
    for (const m of track) {
      const el = page.locator(`#roadmap .track [data-milestone="${m.number}"]`);
      await expect(el.locator('h4 a')).toHaveText(nameOf(m));
      await expect(el.locator('h4 a')).toHaveAttribute('href', m.url);
      await expect(el.locator('.state')).toHaveText(`M${codeOf(m)} · ${stateOf(m)}`);
      await expect(el.locator('.cnt')).toHaveText(`${m.closed} of ${plural(total(m))}`);
      await expect(el.getByRole('img', { name: `${m.closed} of ${plural(total(m))}` })).toBeVisible();
    }
  });

  test('the MVP shows combined milestone progress and four desktop highlights', async ({ page }) => {
    const count = track.reduce((sum, m) => sum + total(m), 0);
    const closed = track.reduce((sum, m) => sum + m.closed, 0);
    const card = page.locator('#roadmap #mvp');
    await expect(card.locator('h3')).toHaveText('MVP');
    await expect(card.locator('.goal')).toHaveText('Build and style a real desktop app in XAML and Rust.');
    await expect(card.locator('.sub')).toHaveText('Windows, macOS and Linux.');
    await expect(card.locator('.pct')).toHaveText(`${Math.floor(100 * closed / count)}%`);
    await expect(card.getByRole('img', { name: `${closed} of ${count} issues closed`, exact: true })).toBeVisible();
    await expect(card.locator('.highlights li b')).toHaveText([
      'XAML: hot reload, then compile', 'Real input', 'MVVM', 'Your own styles',
    ]);
  });

  test('shows the three stages and the API freeze', async ({ page }) => {
    const roadmap = page.locator('#roadmap');
    await expect(roadmap.locator('h2')).toHaveText('From a desktop app to a stable API.');
    await expect(roadmap.locator('h3')).toHaveText(['MVP', 'Feature complete', '1.0']);
    await expect(roadmap.locator('#stable')).toContainText('The freeze has no tracking milestone yet.');
    const text = await roadmap.innerText();
    expect(text).not.toMatch(/\b0\.\d+\b/);
    for (const gone of ['issues to go', 'Want a note']) expect(text).not.toContain(gone);
  });

  for (const [id, milestones] of [['feature-complete', feature], ['stable', web]] as const) {
    test(`shows milestone links, notes and counts in ${id}`, async ({ page }) => {
      const cards = page.locator(`#roadmap #${id} [data-milestone]`);
      await expect(cards).toHaveCount(milestones.length);
      for (const [i, m] of milestones.entries()) {
        const el = cards.nth(i);
        await expect(el).toHaveAttribute('data-code', `M${codeOf(m)}`);
        await expect(el.locator('h4 a')).toHaveText(nameOf(m));
        await expect(el.locator('h4 a')).toHaveAttribute('href', m.url);
        await expect(el.locator('.state')).toHaveText(`M${codeOf(m)} · ${stateOf(m)}`);
        await expect(el.locator('p')).not.toBeEmpty();
        const count = stateOf(m) === 'Planned' ? plural(total(m)) : `${m.closed} of ${plural(total(m))}`;
        await expect(el.locator('.cnt')).toHaveText(count);
        await expect(el.getByRole('img')).toHaveCount(stateOf(m) === 'In progress' ? 1 : 0);
      }
    });
  }

  test('keeps the lone Web card one column wide at 1440px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const width = (selector: string) => page.locator(selector).first()
      .evaluate((el) => el.getBoundingClientRect().width);
    expect(await width('#stable .card')).toBeLessThanOrEqual(await width('#feature-complete .card') + 1);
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

  for (const [width, trackCols, gridCols] of [
    [1440, track.length, 3],
    [1024, track.length, 3],
    [1023, 1, 3],
    [768, 1, 2],
    [375, 1, 1],
  ] as const) {
    test(`lays out ${trackCols} track and ${gridCols} card columns at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.locator('#roadmap').scrollIntoViewIfNeeded();
      expect(await columns(page, '#roadmap .track [data-code]')).toBe(trackCols);
      expect(await columns(page, '#roadmap #feature-complete [data-code]')).toBe(gridCols);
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

  test('keeps a completed card at 4.5:1 against its lightest ice', async ({ page }) => {
    const card = page.locator('#roadmap #feature-complete [data-code]').first();
    await card.evaluate((e) => e.setAttribute('data-status', 'done'));
    const ice: [number, number, number, number] = [0xdf, 0xf3, 0xf2, 0.12];
    const sheen: [number, number, number, number] = [255, 255, 255, 0.06];
    const low = (await textSamples(page, '#roadmap #feature-complete [data-code]:first-child'))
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
