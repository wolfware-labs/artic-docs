import { test, expect } from '@playwright/test';
import { expectNoHorizontalScroll } from './helpers';

test.describe('proofs', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('the three claims are present', async ({ page }) => {
    const proofs = page.locator('#proofs');
    await expect(proofs.getByRole('heading', { level: 2 })).toHaveText('Fewer surprises at runtime.');
    await expect(proofs.getByRole('heading', { level: 3 })).toHaveText([
      'Typed binding checks are planned for M3.',
      'Every platform draws the same pixels.',
      'Screen readers work out of the box.',
    ]);
    await expect(proofs.locator('.intro p')).toHaveText(
      'Explore XAML binding diagnostics, how controls look across platforms, and what a screen reader receives.',
    );
    const binding = proofs.locator('.proof').first().locator('.claim');
    await expect(binding.locator('p')).toHaveText(
      'The compiler will check bindings against your view-model and report misspelled field names and type mismatches at build time.',
    );
    await expect(binding.getByRole('link', { name: 'Planned binding checks', exact: true })).toHaveAttribute(
      'href',
      '/docs/concepts/compiled-bindings/',
    );
  });

  test('carets sit exactly under the typo', async ({ page }) => {
    const term = page.locator('#proofs [data-testid="compiler-error"]');
    await term.scrollIntoViewIfNeeded();
    const lefts = await term.evaluate((el) => {
      const left = (node: Element) => {
        const r = document.createRange();
        r.selectNodeContents(node);
        return r.getBoundingClientRect().left;
      };
      const src = el.querySelector('.src')!;
      const text = src.firstChild as Text;
      const i = text.data.indexOf('Emial');
      const r = document.createRange();
      r.setStart(text, i);
      r.setEnd(text, i + 'Emial'.length);
      return { typo: r.getBoundingClientRect().left, carets: left(el.querySelector('.carets')!) };
    });
    expect(Math.abs(lefts.typo - lefts.carets)).toBeLessThanOrEqual(1);
  });

  test('the error is labeled as a planned illustration', async ({ page }) => {
    const diagnostic = page.getByTestId('compiler-error');
    await expect(diagnostic).toBeVisible();
    expect(await diagnostic.textContent()).toBe([
      '$ cargo build',
      'src/views/login.xaml:6:27: error: `LoginVm` has no member `Emial`',
      '6 |   <TextBox Text="{Binding Emial, Mode=TwoWay}"/>',
      '  |                           ^^^^^',
    ].join('\n'));
    await expect(
      page.locator('#proofs').getByText('Illustration of a planned M3 binding error.'),
    ).toBeVisible();
  });

  const platforms = ['Windows', 'macOS', 'Linux', 'Web', 'iOS', 'Android'];

  test('every platform is shown', async ({ page }) => {
    const same = page.locator('#proofs .same');
    await expect(same.getByRole('list').getByRole('listitem')).toHaveText(platforms);
    await expect(same.locator('.platforms li')).toHaveText(platforms);
    const drawn = await same.locator('.stack [data-name]').evaluateAll((cards) =>
      cards.map((card) => card.getAttribute('data-name')),
    );
    expect([...drawn].sort()).toEqual([...platforms].sort());
  });

  test('the proof keeps its caption', async ({ page }) => {
    await expect(page.locator('#proofs .same .diff')).toHaveText(
      'goldensControls are checked against reference images on Windows, macOS and Linux.',
    );
  });

  test('screen readers skip the drawn stack', async ({ page }) => {
    await expect(page.locator('#proofs .proof').nth(1)).toMatchAriaSnapshot(`
      - article:
        - /children: equal
        - heading "Every platform draws the same pixels." [level=3]
        - paragraph
        - link
        - list:
          - /children: equal
          - listitem: Windows
          - listitem: macOS
          - listitem: Linux
          - listitem: Web
          - listitem: iOS
          - listitem: Android
        - paragraph: goldens Controls are checked against reference images on Windows, macOS and Linux.
    `);
  });

  test('the accessibility panel keeps its look', async ({ page }) => {
    const a11y = page.locator('#proofs .a11y');
    await expect(a11y.locator('.screen')).toHaveCSS('background-color', 'rgb(243, 247, 250)');
    await expect(a11y.locator('.f').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(a11y.locator('.f').first()).toHaveCSS('border-top-color', 'rgb(201, 214, 225)');
    await expect(a11y.locator('.p')).toHaveCSS('background-color', 'rgb(74, 120, 168)');
  });

  test('the accessibility tree keeps its indentation and the bubble reads aloud', async ({ page }) => {
    const row = page.locator('#proofs .tree .nodes > div').nth(3);
    await expect(row).toHaveCSS('white-space', 'pre');
    await expect(page.locator('#proofs .speech')).toHaveText('"Sign in, button"');
  });

  test('the focused row lines up with its siblings', async ({ page }) => {
    const lefts = await page
      .locator('#proofs .tree .nodes > div > span:first-child')
      .evaluateAll((spans) => spans.map((s) => Math.round(s.getBoundingClientRect().left)));
    expect(new Set(lefts).size).toBe(1);
  });

  test('makes no zero-pixel claim', async ({ page }) => {
    await expect(page.locator('#proofs')).not.toContainText(/\b0\s?px\b/i);
  });

  for (const width of [375, 900, 1024, 1100, 1600]) {
    test(`no horizontal scroll at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expectNoHorizontalScroll(page);
    });
  }

  // Both sides of the layout switch (647 and 648 px, the stack container at 599 and 600) and of
  // the proof grid switch (1100 and 1101).
  // The compact layout draws desktops 252 units wide, the wide one 420. The smallest text is the
  // 9-unit phone text compact and the 10-unit phone field wide, times the scale at that width
  // (plan table, rounded down by 0.1 px).
  const layouts: Record<number, { dw: string; minText: number }> = {
    320: { dw: '252', minText: 6.7 },
    375: { dw: '252', minText: 8.1 },
    641: { dw: '252', minText: 8.9 },
    647: { dw: '252', minText: 8.9 },
    648: { dw: '420', minText: 8.1 },
    700: { dw: '420', minText: 8.8 },
    1100: { dw: '420', minText: 9.9 },
    1101: { dw: '420', minText: 9.0 },
    1440: { dw: '420', minText: 9.3 },
  };
  for (const width of Object.keys(layouts).map(Number)) {
    test(`the platform cards hold their text at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const same = page.locator('#proofs .same');
      await same.scrollIntoViewIfNeeded();
      const problems = await same.evaluate((root) => {
        const out: string[] = [];
        const tol = 0.5;
        const stack = root.querySelector('.stack');
        if (!stack) return ['no .stack in .same'];
        const walker = document.createTreeWalker(stack, NodeFilter.SHOW_TEXT);
        let seen = 0;
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const text = (n.textContent ?? '').trim();
          if (!text) continue;
          seen += 1;
          const card = n.parentElement!.closest('[data-name]');
          if (!card) {
            out.push(`${text}: in no card`);
            continue;
          }
          const name = card.getAttribute('data-name');
          const range = document.createRange();
          range.selectNodeContents(n);
          const rects = range.getClientRects();
          if (rects.length !== 1) out.push(`${name} ${text}: ${rects.length} lines`);
          const r = range.getBoundingClientRect();
          const c = card.getBoundingClientRect();
          if (r.left < c.left - tol || r.right > c.right + tol || r.top < c.top - tol || r.bottom > c.bottom + tol) {
            out.push(`${name} ${text}: outside its card`);
          }
          const corners = [
            [r.left + 1, r.top + 1],
            [r.right - 1, r.top + 1],
            [r.left + 1, r.bottom - 1],
            [r.right - 1, r.bottom - 1],
          ];
          for (const [x, y] of corners) {
            const hit = document.elementFromPoint(x, y)?.closest('[data-name]');
            if (hit !== card) {
              out.push(`${name} ${text}: covered by ${hit?.getAttribute('data-name') ?? 'nothing'}`);
              break;
            }
          }
        }
        if (seen < 12) out.push(`only ${seen} texts read`);
        for (const el of stack.querySelectorAll('*')) {
          const style = getComputedStyle(el);
          if (style.overflow === 'hidden' && style.whiteSpace === 'nowrap' && el.scrollWidth > el.clientWidth) {
            out.push(`${el.textContent?.trim()}: cut inside its own box`);
          }
        }
        const evidence = root.closest('.evidence')!.getBoundingClientRect();
        const box = stack.getBoundingClientRect();
        if (box.right > evidence.right + tol || box.left < evidence.left - tol) {
          out.push('stack leaves the evidence column');
        }
        return out;
      });
      expect(problems).toEqual([]);
      await expectNoHorizontalScroll(page);
      const { dw, minText } = layouts[width];
      const measured = await same.locator('.stack').evaluate((stack) => {
        let smallest = Infinity;
        const walker = document.createTreeWalker(stack, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!(n.textContent ?? '').trim()) continue;
          smallest = Math.min(smallest, parseFloat(getComputedStyle(n.parentElement!).fontSize));
        }
        return { dw: getComputedStyle(stack).getPropertyValue('--dw').trim(), smallest };
      });
      expect(measured.dw).toBe(dw);
      expect(measured.smallest).toBeGreaterThanOrEqual(minText);
    });
  }

  test('the mock sign-in app looks the same in the stack and in the accessibility panel', async ({ page }) => {
    const look = (selector: string, props: string[]) =>
      page.locator(selector).first().evaluate((el, names) => {
        const style = getComputedStyle(el);
        return names.map((n) => style.getPropertyValue(n));
      }, props);
    const fieldProps = ['background-color', 'border-top-color', 'color'];
    const buttonProps = ['background-color', 'color'];
    expect(await look('#proofs .same .mac .field', fieldProps)).toEqual(
      await look('#proofs .a11y .ui .f', fieldProps),
    );
    expect(await look('#proofs .same .mac .button', buttonProps)).toEqual(
      await look('#proofs .a11y .ui .p', buttonProps),
    );
    expect(await look('#proofs .same .mac', ['background-color'])).toEqual(
      await look('#proofs .a11y .screen', ['background-color']),
    );
    expect(await look('#proofs .same .mac .form', ['color'])).toEqual(
      await look('#proofs .a11y .screen', ['color']),
    );
  });

  test('the mock app is drawn in the token colors wherever the page shows it', async ({ page }) => {
    // A probe element resolves each token to the rgb value a computed style reports.
    const rgb = (name: string) =>
      page.evaluate((n) => {
        const probe = document.createElement('i');
        probe.style.color = `var(${n}, transparent)`;
        document.body.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      }, name);
    const [bg, ink, edge, hint] = await Promise.all(
      ['--mock-bg', '--mock-ink', '--mock-edge', '--mock-hint'].map(rgb),
    );
    expect([bg, ink, edge, hint]).not.toContain('rgba(0, 0, 0, 0)');
    const colors = (selector: string, prop: string) =>
      page.locator(selector).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
    expect(await colors('#proofs .same .mac', 'background-color')).toBe(bg);
    expect(await colors('#proofs .same .mac .form', 'color')).toBe(ink);
    expect(await colors('#proofs .same .mac .field', 'border-top-color')).toBe(edge);
    expect(await colors('#proofs .same .mac .field', 'color')).toBe(hint);
    expect(await colors('#proofs .a11y .screen', 'background-color')).toBe(bg);
    expect(await colors('#proofs .a11y .ui .f', 'border-top-color')).toBe(edge);
    expect(await colors('#proofs .a11y .ui .f', 'color')).toBe(hint);
    expect(await colors('.hero .hd-screen', 'background-color')).toBe(bg);
    expect(await colors('.hero .hd-screen', 'color')).toBe(ink);
    expect(await colors('.hero .hd-field', 'border-top-color')).toBe(edge);
    expect(await colors('.hero .hd-field', 'color')).toBe(hint);
    expect(await colors('#get-started .window', 'background-color')).toBe(bg);
    expect(await colors('#get-started .window', 'color')).toBe(ink);
  });

  test('claim stacks over evidence when narrow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    const first = page.locator('#proofs .proof').first();
    const claim = await first.locator('.claim').boundingBox();
    const evidence = await first.locator('.evidence').boundingBox();
    expect(evidence!.y).toBeGreaterThanOrEqual(claim!.y + claim!.height);
  });
});
